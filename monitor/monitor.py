"""Monitor diario de licitaciones de Mercado Público en Ñuble.

Uso:
    MP_TICKET=... python monitor/monitor.py

Descarga las licitaciones activas, filtra por rubro y por la Región del Ñuble,
asigna clientes según config.py y escribe un reporte en reportes/.
Guarda su estado en data/ para saber qué es nuevo en la próxima corrida.
"""

import csv
import json
import os
import re
import sys
import time
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import config  # noqa: E402

RAIZ = Path(__file__).resolve().parent.parent
DATA = RAIZ / "data"
REPORTES = RAIZ / "reportes"
API = "https://api.mercadopublico.cl/servicios/v1/publico/licitaciones.json"
FICHA = "https://www.mercadopublico.cl/Procurement/Modules/RFB/DetailsAcquisition.aspx?idlicitacion="
try:
    from zoneinfo import ZoneInfo
    CHILE = ZoneInfo("America/Santiago")
except Exception:  # sin base de zonas horarias: horario de verano de Chile
    CHILE = timezone(timedelta(hours=-3))


def normalizar(texto):
    texto = unicodedata.normalize("NFD", (texto or "").lower())
    return "".join(c for c in texto if unicodedata.category(c) != "Mn")


# Cada palabra clave debe calzar con el inicio de una palabra ("bano" no calza con "urbano").
RUBROS_RE = {r: re.compile(r"\b(" + "|".join(re.escape(normalizar(p)) for p in ps) + ")")
             for r, ps in config.RUBROS.items()}


EXCLUSIONES_RE = {r: re.compile(r"\b(" + "|".join(re.escape(normalizar(p)) for p in ps) + ")")
                  for r, ps in config.EXCLUSIONES.items()}


def rubros_de(texto):
    t = normalizar(texto)
    return [r for r, patron in RUBROS_RE.items()
            if patron.search(t) and not (r in EXCLUSIONES_RE and EXCLUSIONES_RE[r].search(t))]


class ErrorAPI(Exception):
    pass


def consultar(params, intentos=6):
    params = dict(params, ticket=os.environ["MP_TICKET"].strip())
    url = API + "?" + urllib.parse.urlencode(params)
    espera = 3
    ultimo = None
    for _ in range(intentos):
        try:
            with urllib.request.urlopen(url, timeout=90) as r:
                datos = json.load(r)
        except urllib.error.HTTPError as e:
            try:
                datos = json.load(e)
            except Exception:
                datos = None
        except (urllib.error.URLError, TimeoutError, json.JSONDecodeError):
            datos = None
        if datos and "Listado" in datos:
            return datos
        ultimo = datos
        # 10500 = peticiones simultáneas; sin respuesta = red. Se reintenta.
        # Cualquier otro código es un error de la API para esa consulta: no sirve reintentar.
        if datos and datos.get("Codigo") not in (None, 10500):
            break
        time.sleep(espera)
        espera = min(espera * 2, 60)
    raise ErrorAPI(f"{params.get('codigo') or params.get('estado')}: {ultimo}")


def leer_json(ruta, defecto):
    try:
        return json.loads(ruta.read_text(encoding="utf-8"))
    except (FileNotFoundError, json.JSONDecodeError):
        return defecto


def escribir_json(ruta, datos):
    ruta.parent.mkdir(parents=True, exist_ok=True)
    ruta.write_text(json.dumps(datos, ensure_ascii=False, indent=1, sort_keys=True), encoding="utf-8")


def tipo_de(codigo):
    return codigo.rsplit("-", 1)[-1][:2]


def parse_fecha(s):
    if not s:
        return None
    return datetime.fromisoformat(s.split(".")[0]).replace(tzinfo=CHILE)


def resumen_detalle(d):
    c = d.get("Comprador") or {}
    return {
        "nombre": d.get("Nombre", ""),
        "descripcion": (d.get("Descripcion") or "")[:600],
        "organismo": c.get("NombreOrganismo", ""),
        "unidad": c.get("NombreUnidad", ""),
        "comuna": c.get("ComunaUnidad", ""),
        "region": c.get("RegionUnidad", ""),
        "monto": d.get("MontoEstimado"),
        "visibilidad_monto": d.get("VisibilidadMonto"),
        "tipo": d.get("Tipo") or "",
        "cierre": (d.get("Fechas") or {}).get("FechaCierre") or d.get("FechaCierre"),
        "visita": (d.get("Fechas") or {}).get("FechaVisitaTerreno"),
    }


def asignar(rubros, tipo):
    """Devuelve (clientes, nota)."""
    clientes, notas = [], []
    for c in config.CLIENTES:
        if c["rubro"] in rubros:
            if tipo in c["tipos"]:
                clientes.append(c["cliente"])
            elif tipo not in config.TIPOS_ESTANDAR:
                clientes.append(c["cliente"])
                notas.append(f"tipo {tipo}: revisar monto")
    if "Construcción" in rubros and tipo == "LR":
        notas.append("LR: confirmar capacidad")
    if not clientes:
        notas.append("Sin cliente: evaluar")
    return clientes, "; ".join(dict.fromkeys(notas))


def main():
    if not os.environ.get("MP_TICKET"):
        sys.exit("Falta la variable MP_TICKET con el ticket de la API.")
    ahora = datetime.now(CHILE)
    hoy = ahora.strftime("%Y-%m-%d")

    unidades = leer_json(DATA / "unidades.json", {})  # prefijo -> región
    vistos = leer_json(DATA / "vistos.json", {})  # código -> {primera_vez, ...detalle}

    activas = consultar({"estado": "activas"})["Listado"]
    print(f"Licitaciones activas en Chile: {len(activas)}", flush=True)

    candidatas = []
    for x in activas:
        rub = rubros_de(x.get("Nombre", ""))
        if rub:
            candidatas.append((x, rub))
    print(f"Con rubro de la cartera: {len(candidatas)}", flush=True)

    consultas = 0
    fallidas = []
    resultado = []
    for x, rub in candidatas:
        codigo = x["CodigoExterno"]
        prefijo = codigo.split("-")[0]
        if unidades.get(prefijo, {}).get("region", config.REGION_OBJETIVO) != config.REGION_OBJETIVO:
            continue  # unidad conocida de otra región
        if codigo not in vistos or "region" not in vistos[codigo]:
            time.sleep(config.PAUSA_SEGUNDOS)
            consultas += 1
            try:
                det = consultar({"codigo": codigo})["Listado"]
            except ErrorAPI as e:
                print(f"  Se omite {codigo}: {e}", flush=True)
                fallidas.append(codigo)
                continue
            if consultas % 50 == 0:
                print(f"  {consultas} detalles consultados…", flush=True)
                escribir_json(DATA / "unidades.json", unidades)
                escribir_json(DATA / "vistos.json", vistos)
            if not det:
                continue
            info = resumen_detalle(det[0])
            unidades[prefijo] = {"region": info["region"], "organismo": info["organismo"]}
            if info["region"] != config.REGION_OBJETIVO:
                continue
            vistos[codigo] = dict(info, primera_vez=hoy)
        info = vistos[codigo]
        rub = rubros_de(info["nombre"] + " " + info["descripcion"]) or rub
        tipo = info["tipo"] or tipo_de(codigo)
        clientes, nota = asignar(rub, tipo)
        cierre = parse_fecha(info["cierre"])
        horas = round((cierre - ahora).total_seconds() / 3600) if cierre else None
        resultado.append({
            "codigo": codigo,
            "nombre": info["nombre"],
            "organismo": info["organismo"],
            "comuna": info["comuna"],
            "tipo": tipo,
            "monto": info["monto"] if info.get("visibilidad_monto") != 0 else None,
            "cierre": cierre.strftime("%d-%m-%Y %H:%M") if cierre else "",
            "horas": horas,
            "rubros": ", ".join(rub),
            "clientes": ", ".join(clientes),
            "nota": nota,
            "nueva": info["primera_vez"] == hoy,
            "enlace": FICHA + codigo,
        })
    print(f"Consultas de detalle: {consultas} · Omitidas por error de la API: {len(fallidas)} · En Ñuble: {len(resultado)}")

    # Olvidar lo que ya cerró hace más de 30 días
    limite = (ahora - timedelta(days=30)).strftime("%Y-%m-%dT%H:%M")
    vistos = {k: v for k, v in vistos.items() if (v.get("cierre") or "9999") >= limite}
    escribir_json(DATA / "unidades.json", unidades)
    escribir_json(DATA / "vistos.json", vistos)

    resultado = [r for r in resultado if r["horas"] is None or r["horas"] >= 0]
    resultado.sort(key=lambda r: (r["horas"] if r["horas"] is not None else 10**6))
    escribir_reportes(resultado, ahora)


def fmt_monto(m):
    return f"${m:,.0f}".replace(",", ".") if isinstance(m, (int, float)) and m else "no indicado"


def fila_md(r):
    marca = "🆕 " if r["nueva"] else ""
    return (f"| {marca}[{r['codigo']}]({r['enlace']}) | {r['nombre'][:90]} | {r['organismo'][:45]} | "
            f"{r['tipo']} | {fmt_monto(r['monto'])} | {r['cierre']} | {r['horas'] if r['horas'] is not None else ''} | "
            f"{r['clientes'] or '—'} | {r['nota']} |")


def escribir_reportes(res, ahora):
    REPORTES.mkdir(exist_ok=True)
    fecha = ahora.strftime("%Y-%m-%d")
    cab = ("| Código | Nombre | Organismo | Tipo | Monto | Cierre | Horas | Cliente | Nota |\n"
           "|---|---|---|---|---|---|---|---|---|")
    urgentes = [r for r in res if r["horas"] is not None and r["horas"] <= config.HORAS_URGENTE]
    nuevas = [r for r in res if r["nueva"]]

    partes = [f"# Licitaciones en Ñuble · {ahora.strftime('%d-%m-%Y %H:%M')}\n",
              f"**{len(res)}** abiertas con rubro de la cartera · **{len(nuevas)}** nuevas · "
              f"**{len(urgentes)}** cierran en {config.HORAS_URGENTE} h.\n",
              "_Las compras ágiles no vienen en la API pública: revisarlas en el buscador._\n"]
    if urgentes:
        partes += [f"## ⏰ Cierran en las próximas {config.HORAS_URGENTE} horas\n", cab,
                   *map(fila_md, urgentes), ""]
    if nuevas:
        partes += ["## 🆕 Nuevas desde la última revisión\n", cab, *map(fila_md, nuevas), ""]
    for rubro in config.RUBROS:
        grupo = [r for r in res if rubro in r["rubros"]]
        if grupo:
            partes += [f"## {rubro} ({len(grupo)})\n", cab, *map(fila_md, grupo), ""]
    texto = "\n".join(partes)
    (REPORTES / f"{fecha}.md").write_text(texto, encoding="utf-8")
    (REPORTES / "ultimo.md").write_text(texto, encoding="utf-8")

    campos = ["codigo", "nombre", "organismo", "comuna", "tipo", "monto", "cierre", "horas",
              "rubros", "clientes", "nota", "nueva", "enlace"]
    with open(REPORTES / f"{fecha}.csv", "w", newline="", encoding="utf-8-sig") as f:
        w = csv.DictWriter(f, fieldnames=campos, delimiter=";")
        w.writeheader()
        w.writerows(res)
    print(f"Reporte: reportes/{fecha}.md")


if __name__ == "__main__":
    main()
