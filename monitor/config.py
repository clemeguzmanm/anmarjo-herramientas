"""Reglas del monitor: rubros, palabras clave y cartera de clientes.

Las palabras se comparan sin tildes y en minúsculas, contra el nombre
de la licitación (y su descripción, cuando ya se leyó el detalle).
"""

REGION_OBJETIVO = "Región del Ñuble"

# Tipos de licitación según monto (en UTM):
# L1 < 100 · LE 100-1.000 · LP 1.000-2.000 · LQ 2.000-5.000 · LR > 5.000
TIPOS_ESTANDAR = ["L1", "LE", "LP", "LQ", "LR"]

RUBROS = {
    "Construcción": [
        "construccion", "reparacion", "mejoramiento", "habilitacion", "conservacion",
        "pintura", "techumbre", "techo", "cierre perimetral", "cierro", "luminaria",
        "iluminacion", "vereda", "multicancha", "sede social", "bano", "obra",
        "ampliacion", "remodelacion", "normalizacion", "pavimento", "pavimentacion",
        "hormigon", "infraestructura", "edificacion", "reposicion", "mantencion de edificio",
        "electrica", "alcantarillado", "agua potable", "plaza",
        "cubierta", "radier", "muro", "galpon", "estanque", "camarines",
    ],
    "Alimentación": [
        "alimentacion", "alimento", "colacion", "coffee", "cafe", "almuerzo",
        "banqueteria", "catering", "cena", "comida", "restaurant", "desayuno",
        "cocteleria", "coctel",
    ],
    "Invernaderos/Maquinaria": [
        "invernadero", "arriendo de maquinaria", "maquinaria", "retroexcavadora",
        "motoniveladora", "excavadora", "camion tolva", "arriendo de camion",
        "arriendo de equipos", "rodillo compactador",
    ],
    "Áreas verdes/Aseo": [
        "areas verdes", "area verde", "jardin", "poda", "mantencion de calles",
        "limpieza", "aseo", "barrido", "desmalezado", "roce", "paisajismo",
        "mantencion de plazas", "riego",
    ],
    "Publicidad": [
        "publicidad", "difusion", "impresion", "pendon", "lienzo", "grafica",
        "merchandising", "regalo", "evento", "sonido", "escenario", "amplificacion",
        "animacion", "show", "aniversario", "produccion de", "letrero", "señaletica",
        "senaletica", "banderas", "souvenir", "folleto",
    ],
}

# Si el texto contiene alguna de estas palabras, no se clasifica en ese rubro.
EXCLUSIONES = {
    "Construcción": [
        "vehiculo", "camioneta", "flota", "granel", "distribucion de agua", "distrib. agua",
        "suministro de agua", "camion aljibe", "aljibe", "concesion",
    ],
}

# Cliente: rubro y tipos de licitación que puede tomar.
CLIENTES = [
    {"cliente": "El Corralero", "rubro": "Alimentación", "tipos": ["L1"]},
    {"cliente": "Mauricio Opazo", "rubro": "Construcción", "tipos": ["L1", "LE", "LP", "LQ", "LR"]},
    {"cliente": "El Renegado", "rubro": "Construcción", "tipos": ["L1", "LE", "LP", "LQ", "LR"]},
    {"cliente": "Bima", "rubro": "Invernaderos/Maquinaria", "tipos": ["LE", "LP", "LQ"]},
    {"cliente": "Luis Hizmeri", "rubro": "Áreas verdes/Aseo", "tipos": ["LE", "LP", "LQ"]},
]

# Anmarjo postula solo compras ágiles de hasta $7.000.000, que esta API no entrega.
# Las licitaciones de publicidad se informan como "Sin cliente: evaluar".

HORAS_URGENTE = 48
PAUSA_SEGUNDOS = 1.5  # entre consultas de detalle, para no saturar la API
