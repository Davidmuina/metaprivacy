"""
MetaPrivacy - Backend API (v2.3 final)
FastAPI + Pillow + piexif

Procesa metadatos EXIF, GPS, XMP e IPTC en imagenes digitales.
Cubre los requisitos funcionales RF-01 a RF-13, los de seguridad RS-01 a RS-04
y los de privacidad RP-01 a RP-04 definidos en la memoria del TFG.

Instalacion:
    pip install fastapi uvicorn python-multipart Pillow piexif defusedxml

Ejecucion:
    uvicorn main:app --reload --port 8000
"""

from __future__ import annotations

import io
import json
import os
import threading
import time
import uuid
from typing import Any, Dict, List, Optional

from fastapi import (
    BackgroundTasks,
    FastAPI,
    File,
    Form,
    HTTPException,
    UploadFile,
)
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from PIL import ExifTags, Image, IptcImagePlugin

try:
    import piexif
    PIEXIF_AVAILABLE = True
except ImportError:
    PIEXIF_AVAILABLE = False


# ================================================================
#  App y CORS
# ================================================================
app = FastAPI(title="MetaPrivacy API", version="2.3.0")

_default_origins = "http://localhost:5173,http://localhost:3000,http://127.0.0.1:5173"
ALLOWED_ORIGINS = os.getenv("ALLOWED_ORIGINS", _default_origins).split(",")

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=False,
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)

# ================================================================
#  Configuracion de archivos temporales
# ================================================================
TEMP_FOLDER = "temp"
TEMP_TTL_SECONDS = 600
MAX_FILE_SIZE_MB = 20
ALLOWED_EXTENSIONS = {".jpg", ".jpeg", ".png", ".tif", ".tiff", ".heic", ".heif"}

os.makedirs(TEMP_FOLDER, exist_ok=True)


def _cleanup_old_files() -> None:
    now = time.time()
    try:
        for fname in os.listdir(TEMP_FOLDER):
            fpath = os.path.join(TEMP_FOLDER, fname)
            try:
                if os.path.isfile(fpath) and (now - os.path.getmtime(fpath)) > TEMP_TTL_SECONDS:
                    os.remove(fpath)
            except OSError:
                pass
    except OSError:
        pass


def _schedule_cleanup() -> None:
    while True:
        time.sleep(300)
        _cleanup_old_files()


threading.Thread(target=_schedule_cleanup, daemon=True).start()


def _delete_file_later(path: str, delay: int = 60) -> None:
    def _do() -> None:
        time.sleep(delay)
        try:
            if os.path.exists(path):
                os.remove(path)
        except OSError:
            pass
    threading.Thread(target=_do, daemon=True).start()


# ================================================================
#  Mapas: categoria, sensibilidad y explicacion
# ================================================================

CATEGORY_MAP: Dict[str, str] = {
    "GPSInfo": "Localizacion",
    "GPSLatitude": "Localizacion",
    "GPSLongitude": "Localizacion",
    "GPSAltitude": "Localizacion",
    "GPSLatitudeRef": "Localizacion",
    "GPSLongitudeRef": "Localizacion",
    "GPSAltitudeRef": "Localizacion",
    "GPSTimeStamp": "Localizacion",
    "GPSDateStamp": "Localizacion",
    "GPSImgDirection": "Localizacion",
    "GPSImgDirectionRef": "Localizacion",
    "GPSDestLatitude": "Localizacion",
    "GPSDestLongitude": "Localizacion",
    "GPSSpeedRef": "Localizacion",
    "GPSSpeed": "Localizacion",
    "Make": "Dispositivo",
    "Model": "Dispositivo",
    "HostComputer": "Dispositivo",
    "Software": "Dispositivo",
    "LensMake": "Dispositivo",
    "LensModel": "Dispositivo",
    "BodySerialNumber": "Dispositivo",
    "CameraOwnerName": "Dispositivo",
    "DateTime": "Captura",
    "DateTimeOriginal": "Captura",
    "DateTimeDigitized": "Captura",
    "SubSecTime": "Captura",
    "SubSecTimeOriginal": "Captura",
    "ExposureTime": "Captura",
    "FNumber": "Captura",
    "ISOSpeedRatings": "Captura",
    "ShutterSpeedValue": "Captura",
    "ApertureValue": "Captura",
    "BrightnessValue": "Captura",
    "ExposureBiasValue": "Captura",
    "MaxApertureValue": "Captura",
    "MeteringMode": "Captura",
    "Flash": "Captura",
    "FocalLength": "Captura",
    "ExposureProgram": "Captura",
    "ExposureMode": "Captura",
    "WhiteBalance": "Captura",
    "DigitalZoomRatio": "Captura",
    "SceneCaptureType": "Captura",
    "Contrast": "Captura",
    "Saturation": "Captura",
    "Sharpness": "Captura",
    "XResolution": "Edicion",
    "YResolution": "Edicion",
    "ResolutionUnit": "Edicion",
    "Orientation": "Edicion",
    "YCbCrPositioning": "Edicion",
    "ExifOffset": "Edicion",
    "ExifVersion": "Edicion",
    "ColorSpace": "Edicion",
    "PixelXDimension": "Edicion",
    "PixelYDimension": "Edicion",
    "Compression": "Edicion",
    "ImageDescription": "Edicion",
    "Copyright": "Edicion",
    "Artist": "Edicion",
    "UserComment": "Edicion",
    "FlashPixVersion": "Edicion",
    "InteroperabilityOffset": "Edicion",
    "JPEGInterchangeFormat": "Edicion",
    "JPEGInterchangeFormatLength": "Edicion",
    "ThumbnailOffset": "Edicion",
    "ThumbnailLength": "Edicion",
    "SceneType": "Edicion",
    "CustomRendered": "Edicion",
    "LightSource": "Edicion",
    "SensingMethod": "Edicion",
    "FileSource": "Edicion",
}

SENSITIVITY: Dict[str, List[str]] = {
    "Alto": [
        "GPSInfo", "GPSLatitude", "GPSLongitude", "GPSAltitude",
        "GPSLatitudeRef", "GPSLongitudeRef", "GPSTimeStamp", "GPSDateStamp",
        "GPSDestLatitude", "GPSDestLongitude", "GPSImgDirection",
        "HostComputer", "BodySerialNumber", "CameraOwnerName",
    ],
    "Medio": [
        "DateTime", "DateTimeOriginal", "DateTimeDigitized",
        "Software", "Make", "Model", "LensMake", "LensModel",
        "Artist", "Copyright", "ImageDescription", "UserComment",
    ],
}

EXPLANATIONS: Dict[str, str] = {
    "GPSInfo": "Contiene informacion GPS asociada a la fotografia. Puede revelar domicilios, lugares frecuentes o rutas habituales.",
    "GPSLatitude": "Latitud GPS de captura. Identifica la posicion geografica exacta.",
    "GPSLongitude": "Longitud GPS de captura. Junto a la latitud permite localizar la imagen en un mapa.",
    "GPSAltitude": "Altitud GPS registrada durante la captura.",
    "GPSLatitudeRef": "Referencia de hemisferio (Norte/Sur) de la latitud.",
    "GPSLongitudeRef": "Referencia de hemisferio (Este/Oeste) de la longitud.",
    "GPSTimeStamp": "Hora UTC en que se registro la posicion GPS.",
    "GPSDateStamp": "Fecha en que se registro la posicion GPS.",
    "GPSImgDirection": "Direccion hacia la que apuntaba la camara durante la captura.",
    "GPSDestLatitude": "Latitud del destino indicado si la imagen forma parte de una ruta.",
    "GPSDestLongitude": "Longitud del destino indicado si la imagen forma parte de una ruta.",
    "GPSSpeed": "Velocidad de desplazamiento registrada durante la captura.",
    "HostComputer": "Identifica el equipo o dispositivo en que se proceso la imagen.",
    "BodySerialNumber": "Numero de serie unico del cuerpo de la camara.",
    "CameraOwnerName": "Nombre del propietario registrado en la camara.",
    "DateTime": "Fecha y hora de la ultima modificacion del archivo.",
    "DateTimeOriginal": "Fecha y hora exactas en que se tomo la fotografia.",
    "DateTimeDigitized": "Fecha y hora en que la imagen fue digitalizada o importada.",
    "Software": "Software utilizado para editar o exportar la imagen.",
    "Make": "Fabricante del dispositivo de captura (Apple, Samsung, Canon).",
    "Model": "Modelo exacto del dispositivo utilizado.",
    "LensMake": "Fabricante del objetivo utilizado durante la captura.",
    "LensModel": "Modelo del objetivo. Puede identificar equipamiento especifico.",
    "Artist": "Nombre del autor registrado en los metadatos.",
    "Copyright": "Informacion de derechos de autor asociada al archivo.",
    "ImageDescription": "Descripcion textual incrustada en la imagen.",
    "UserComment": "Campo de texto libre que puede contener notas personales.",
    "Orientation": "Orientacion de la imagen (horizontal, vertical, rotada).",
    "XResolution": "Resolucion horizontal en pixeles por unidad.",
    "YResolution": "Resolucion vertical en pixeles por unidad.",
    "ResolutionUnit": "Unidad de resolucion (pulgadas, centimetros).",
    "YCbCrPositioning": "Parametro tecnico del espacio de color YCbCr.",
    "ExifOffset": "Referencia interna al bloque EXIF.",
    "ExifVersion": "Version del estandar EXIF utilizada.",
    "ColorSpace": "Espacio de color de la imagen (sRGB, AdobeRGB).",
    "PixelXDimension": "Ancho en pixeles de la imagen.",
    "PixelYDimension": "Alto en pixeles de la imagen.",
    "ExposureTime": "Tiempo de exposicion del obturador.",
    "FNumber": "Apertura del diafragma utilizada.",
    "ISOSpeedRatings": "Sensibilidad ISO configurada.",
    "Flash": "Indica si el flash se activo durante la toma.",
    "FocalLength": "Distancia focal del objetivo.",
    "WhiteBalance": "Modo de balance de blancos (automatico o manual).",
    "ExposureMode": "Modo de exposicion (automatico, manual, bracketing).",
    "SceneCaptureType": "Tipo de escena (paisaje, retrato, nocturna).",
    "Compression": "Algoritmo de compresion aplicado al archivo.",
    "MeteringMode": "Modo de medicion de la exposicion.",
    "SubSecTimeOriginal": "Fraccion de segundo de la marca temporal original.",
}


def get_sensitivity(key: str) -> str:
    if key in SENSITIVITY["Alto"]:
        return "Alto"
    if key in SENSITIVITY["Medio"]:
        return "Medio"
    return "Bajo"


def get_category(key: str) -> str:
    return CATEGORY_MAP.get(key, "Otros")


def get_explanation(key: str) -> str:
    return EXPLANATIONS.get(key, "Metadato tecnico asociado al archivo de imagen.")


def get_sensitivity_xmp(xmp_key: str) -> str:
    """Sensibilidad orientativa de un campo XMP segun su nombre."""
    low = xmp_key.lower()
    if any(t in low for t in ("gps", "location", "lat", "lon", "geo")):
        return "Alto"
    if any(t in low for t in ("creator", "author", "rights", "owner", "date", "serial", "make", "model")):
        return "Medio"
    return "Bajo"


# ================================================================
#  Serializacion de valores
# ================================================================

def _serialize_value(value: Any) -> str:
    if isinstance(value, bytes):
        try:
            decoded = value.decode("utf-8", errors="replace").strip("\x00").strip()
            return decoded if decoded else value.hex()
        except Exception:
            return value.hex()
    if isinstance(value, tuple):
        return ", ".join(_serialize_value(v) for v in value)
    if isinstance(value, list):
        return ", ".join(_serialize_value(v) for v in value)
    if isinstance(value, dict):
        return ", ".join(f"{k}: {_serialize_value(v)}" for k, v in value.items())
    return str(value)


def _flatten_xmp(data: Any, prefix: str = "") -> Dict[str, Any]:
    """Aplana el diccionario anidado que devuelve getxmp() en pares clave-valor."""
    flat: Dict[str, Any] = {}
    if isinstance(data, dict):
        for k, v in data.items():
            key = k if not prefix else f"{prefix}.{k}"
            if isinstance(v, (dict, list)):
                flat.update(_flatten_xmp(v, key))
            else:
                if v not in (None, "", []):
                    flat[key] = v
    elif isinstance(data, list):
        for i, item in enumerate(data):
            if isinstance(item, (dict, list)):
                flat.update(_flatten_xmp(item, f"{prefix}[{i}]"))
            else:
                if item not in (None, "", []):
                    flat[f"{prefix}[{i}]"] = item
    else:
        if data not in (None, "", []):
            flat[prefix] = data
    return flat


# ================================================================
#  Extraccion de metadatos (EXIF + GPS + XMP + IPTC)
# ================================================================

def extract_metadata(image: Image.Image) -> Dict[str, Dict[str, str]]:
    fields: Dict[str, Dict[str, str]] = {}

    # ---- EXIF y GPS ----
    try:
        raw_exif = image.getexif()
    except Exception:
        raw_exif = None

    if raw_exif:
        for tag_id, value in raw_exif.items():
            tag_name = ExifTags.TAGS.get(tag_id, f"Tag_{tag_id}")

            if tag_name == "GPSInfo":
                gps_fields: Dict[int, Any] = {}

                try:
                    gps_fields = raw_exif.get_ifd(ExifTags.IFD.GPSInfo)
                except Exception:
                    if isinstance(value, dict):
                        gps_fields = value

                if gps_fields:
                    for gps_id, gps_val in gps_fields.items():
                        gps_name = ExifTags.GPSTAGS.get(gps_id, f"GPS_{gps_id}")
                        fields[gps_name] = {
                            "value": _serialize_value(gps_val),
                            "category": get_category(gps_name),
                            "sensitivity": get_sensitivity(gps_name),
                            "explanation": get_explanation(gps_name),
                        }

                    fields["GPSInfo"] = {
                        "value": f"{len(gps_fields)} campos GPS detectados",
                        "category": "Localizacion",
                        "sensitivity": "Alto",
                        "explanation": get_explanation("GPSInfo"),
                    }

                continue

            fields[tag_name] = {
                "value": _serialize_value(value),
                "category": get_category(tag_name),
                "sensitivity": get_sensitivity(tag_name),
                "explanation": get_explanation(tag_name),
            }

    # ---- XMP ----
    xmp_data: Dict[str, Any] = {}
    try:
        xmp_data = image.getxmp()  # Requiere Pillow >= 8.2 y defusedxml
    except Exception:
        xmp_data = {}

    if xmp_data:
        flat = _flatten_xmp(xmp_data)
        for xmp_key, xmp_val in flat.items():
            # Se omiten claves estructurales vacias del namespace
            clean_key = xmp_key.replace("{adobe:ns:meta/}", "").strip(".")
            if not clean_key:
                continue
            name = f"XMP:{clean_key}"
            fields[name] = {
                "value": _serialize_value(xmp_val),
                "category": "Edicion",
                "sensitivity": get_sensitivity_xmp(clean_key),
                "explanation": "Metadato XMP de edicion o gestion incrustado por software de tratamiento de imagen. Puede incluir autoria, fechas o referencias del flujo de edicion.",
            }

    # ---- IPTC ----
    iptc = None
    try:
        iptc = IptcImagePlugin.getiptcinfo(image)
    except Exception:
        iptc = None

    if iptc:
        for tag_tuple, raw in iptc.items():
            try:
                record, dataset = tag_tuple
            except (ValueError, TypeError):
                continue
            name = f"IPTC:{record}:{dataset}"
            fields[name] = {
                "value": _serialize_value(raw),
                "category": "Edicion",
                "sensitivity": "Medio",
                "explanation": "Metadato IPTC descriptivo o de autoria (titulo, creditos, palabras clave o derechos de uso). Habitual en entornos periodisticos y editoriales.",
            }

    return fields


# ================================================================
#  Calculo del risk score (indice de privacidad 0-100)
# ================================================================

SENSITIVITY_WEIGHTS = {"Alto": 12, "Medio": 4, "Bajo": 1}
GPS_PENALTY = 35
MAX_EXPECTED_SCORE = 150


def calculate_risk_score(fields: Dict[str, Dict[str, str]]) -> int:
    if not fields:
        return 100

    raw_score = 0
    has_gps = False

    for info in fields.values():
        raw_score += SENSITIVITY_WEIGHTS.get(info["sensitivity"], 1)
        if info["category"] == "Localizacion":
            has_gps = True

    if has_gps:
        raw_score += GPS_PENALTY

    privacy = max(0, 100 - int((raw_score / MAX_EXPECTED_SCORE) * 100))
    return privacy


# ================================================================
#  Sanitizacion selectiva
# ================================================================

PROFILE_RULES: Dict[str, Dict[str, Any]] = {
    "Estricto": {
        "keep_categories": set(),
        "keep_sensitivities": set(),
        "keep_fields": {"Orientation"},
    },
    "Equilibrado": {
        "keep_categories": {"Edicion", "Captura"},
        "keep_sensitivities": {"Bajo"},
        "keep_fields": set(),
    },
    "Conservador": {
        "keep_categories": {"Edicion", "Captura", "Dispositivo"},
        "keep_sensitivities": {"Bajo", "Medio"},
        "keep_fields": set(),
    },
}


def should_keep_field(key: str, info: Dict[str, str], profile: str, custom_keep: List[str]) -> bool:
    if profile == "Personalizado":
        return key in custom_keep

    # XMP e IPTC se eliminan en los tres perfiles automaticos.
    # Solo pueden conservarse de forma manual mediante el perfil Personalizado.
    if key.startswith("XMP:") or key.startswith("IPTC:"):
        return False

    rules = PROFILE_RULES.get(profile, PROFILE_RULES["Equilibrado"])

    if key in rules["keep_fields"]:
        return True

    if info["category"] == "Localizacion" and profile in ("Estricto", "Equilibrado"):
        return False

    return (
        info["sensitivity"] in rules["keep_sensitivities"]
        or info["category"] in rules["keep_categories"]
    )


def _build_clean_exif_bytes(original_exif_bytes: Optional[bytes], kept_tag_names: set) -> Optional[bytes]:
    if not PIEXIF_AVAILABLE or not original_exif_bytes or not kept_tag_names:
        return None

    try:
        exif_dict = piexif.load(original_exif_bytes)
    except Exception:
        return None

    def _name_to_id(ifd_tags: Dict[int, Any]) -> Dict[str, int]:
        result: Dict[str, int] = {}
        for tag_id, tag_info in ifd_tags.items():
            name = tag_info.get("name") if isinstance(tag_info, dict) else None
            if name:
                result[name] = tag_id
        return result

    try:
        map_0th = _name_to_id(piexif.TAGS["0th"])
        map_exif = _name_to_id(piexif.TAGS["Exif"])
        map_gps = _name_to_id(piexif.TAGS["GPS"])
        map_1st = _name_to_id(piexif.TAGS["1st"])
    except (KeyError, AttributeError):
        return None

    new_exif: Dict[str, Any] = {
        "0th": {},
        "Exif": {},
        "GPS": {},
        "1st": {},
        "thumbnail": None,
    }

    for ifd_name, name_map in [
        ("0th", map_0th),
        ("Exif", map_exif),
        ("GPS", map_gps),
        ("1st", map_1st),
    ]:
        for tag_name in kept_tag_names:
            tag_id = name_map.get(tag_name)
            if tag_id is not None and tag_id in exif_dict.get(ifd_name, {}):
                new_exif[ifd_name][tag_id] = exif_dict[ifd_name][tag_id]

    try:
        return piexif.dump(new_exif)
    except Exception:
        return None


def sanitize_image(image: Image.Image, fields: Dict[str, Dict[str, str]], profile: str, custom_keep: List[str]) -> bytes:
    fields_to_keep = {
        k for k, info in fields.items()
        if should_keep_field(k, info, profile, custom_keep)
    }

    # Solo los nombres EXIF/GPS reales pueden reinyectarse via piexif.
    # Las claves XMP: e IPTC: se excluyen del bloque EXIF (no se reescriben).
    exif_tag_names = {
        k for k in fields_to_keep
        if not k.startswith("XMP:") and not k.startswith("IPTC:")
    }

    original_exif_bytes = image.info.get("exif") if hasattr(image, "info") else None
    clean_exif_bytes = _build_clean_exif_bytes(original_exif_bytes, exif_tag_names)

    clean = image.convert("RGB")
    buffer = io.BytesIO()

    # Al reconstruir la imagen con Pillow no se arrastran XMP ni IPTC del original,
    # por lo que su eliminacion en los perfiles automaticos es efectiva.
    if clean_exif_bytes:
        clean.save(buffer, format="JPEG", exif=clean_exif_bytes, quality=95)
    else:
        clean.save(buffer, format="JPEG", quality=95)

    buffer.seek(0)
    return buffer.read()


# ================================================================
#  Endpoints
# ================================================================

@app.get("/")
def health() -> Dict[str, str]:
    return {"status": "ok", "service": "MetaPrivacy API", "version": "2.3.0"}


@app.post("/analyze")
async def analyze_image(file: UploadFile = File(...)) -> Dict[str, Any]:
    ext = os.path.splitext(file.filename or "")[1].lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=415,
            detail="Formato no soportado. Admitidos: JPEG, PNG, TIFF, HEIC.",
        )

    contents = await file.read()

    if len(contents) == 0:
        raise HTTPException(status_code=400, detail="Archivo vacio.")

    if len(contents) > MAX_FILE_SIZE_MB * 1024 * 1024:
        raise HTTPException(
            status_code=413,
            detail=f"El archivo supera el limite de {MAX_FILE_SIZE_MB} MB.",
        )

    try:
        image = Image.open(io.BytesIO(contents))
        image.verify()
        image = Image.open(io.BytesIO(contents))
    except Exception:
        raise HTTPException(status_code=422, detail="El archivo no es una imagen valida.")

    fields = extract_metadata(image)
    privacy_score = calculate_risk_score(fields)

    by_category: Dict[str, List[Dict[str, str]]] = {}
    for key, info in fields.items():
        cat = info["category"]
        by_category.setdefault(cat, []).append({
            "key": key,
            "value": info["value"],
            "sensitivity": info["sensitivity"],
            "explanation": info["explanation"],
            "category": cat,
        })

    session_id = str(uuid.uuid4())
    original_path = os.path.join(TEMP_FOLDER, f"{session_id}_original.jpg")
    original_exif = image.info.get("exif", b"") if hasattr(image, "info") else b""
    try:
        if original_exif:
            image.convert("RGB").save(
                original_path, format="JPEG", exif=original_exif, quality=95
            )
        else:
            image.convert("RGB").save(original_path, format="JPEG", quality=95)
    except Exception:
        image.convert("RGB").save(original_path, format="JPEG", quality=95)

    stats = {
        "total": len(fields),
        "high_risk": sum(1 for v in fields.values() if v["sensitivity"] == "Alto"),
        "medium_risk": sum(1 for v in fields.values() if v["sensitivity"] == "Medio"),
        "low_risk": sum(1 for v in fields.values() if v["sensitivity"] == "Bajo"),
        "has_gps": any(v["category"] == "Localizacion" for v in fields.values()),
    }

    return {
        "session_id": session_id,
        "filename": file.filename,
        "privacy_score": privacy_score,
        "stats": stats,
        "fields": fields,
        "by_category": by_category,
    }


@app.post("/sanitize")
async def sanitize_endpoint(
    session_id: str = Form(...),
    profile: str = Form(...),
    custom_keep: Optional[str] = Form(None),
) -> Dict[str, Any]:
    valid_profiles = {"Estricto", "Equilibrado", "Conservador", "Personalizado"}
    if profile not in valid_profiles:
        raise HTTPException(
            status_code=400,
            detail=f"Perfil no valido. Opciones: {', '.join(valid_profiles)}",
        )

    try:
        uuid.UUID(session_id)
    except ValueError:
        raise HTTPException(status_code=400, detail="session_id no valido.")

    original_path = os.path.join(TEMP_FOLDER, f"{session_id}_original.jpg")

    real_path = os.path.realpath(original_path)
    real_temp = os.path.realpath(TEMP_FOLDER)
    if not real_path.startswith(real_temp + os.sep) and real_path != real_temp:
        raise HTTPException(status_code=400, detail="Ruta no valida.")

    if not os.path.exists(real_path):
        raise HTTPException(
            status_code=404,
            detail="Sesion no encontrada o expirada. Vuelve a subir la imagen.",
        )

    custom_keep_list: List[str] = []
    if profile == "Personalizado" and custom_keep:
        try:
            parsed = json.loads(custom_keep)
            if not isinstance(parsed, list):
                raise ValueError
            custom_keep_list = [str(x) for x in parsed]
        except (json.JSONDecodeError, ValueError):
            raise HTTPException(
                status_code=400,
                detail="custom_keep debe ser un array JSON de strings.",
            )

    image = Image.open(real_path)
    fields = extract_metadata(image)

    sanitized_bytes = sanitize_image(image, fields, profile, custom_keep_list)

    sanitized_filename = f"{session_id}_sanitized.jpg"
    sanitized_path = os.path.join(TEMP_FOLDER, sanitized_filename)
    with open(sanitized_path, "wb") as f:
        f.write(sanitized_bytes)

    sanitized_loaded = Image.open(sanitized_path)
    sanitized_fields = extract_metadata(sanitized_loaded)
    sanitized_score = calculate_risk_score(sanitized_fields)
    original_score = calculate_risk_score(fields)

    verification: List[Dict[str, str]] = []
    all_keys = set(fields.keys()) | set(sanitized_fields.keys())
    for key in sorted(all_keys):
        was_present = key in fields
        still_present = key in sanitized_fields
        sensitivity = (
            fields.get(key, {}).get("sensitivity")
            or sanitized_fields.get(key, {}).get("sensitivity")
            or "Bajo"
        )
        category = (
            fields.get(key, {}).get("category")
            or sanitized_fields.get(key, {}).get("category")
            or "Otros"
        )
        verification.append({
            "key": key,
            "original": "Detectado" if was_present else "Ausente",
            "sanitized": "Conservado" if still_present else "Eliminado",
            "status": "kept" if still_present else "removed",
            "sensitivity": sensitivity,
            "category": category,
        })

    removed_count = sum(
        1 for v in verification
        if v["status"] == "removed" and v["original"] == "Detectado"
    )
    kept_count = sum(1 for v in verification if v["status"] == "kept")

    return {
        "sanitized_filename": sanitized_filename,
        "profile_applied": profile,
        "original_score": original_score,
        "sanitized_score": sanitized_score,
        "removed_count": removed_count,
        "kept_count": kept_count,
        "verification": verification,
        "remaining_fields": sanitized_fields,
    }


@app.get("/download/{filename}")
async def download_clean_image(filename: str, background_tasks: BackgroundTasks) -> FileResponse:
    safe_name = os.path.basename(filename)
    if safe_name != filename or not safe_name:
        raise HTTPException(status_code=400, detail="Nombre de archivo no valido.")

    path = os.path.join(TEMP_FOLDER, safe_name)
    real_path = os.path.realpath(path)
    real_temp = os.path.realpath(TEMP_FOLDER)

    if not real_path.startswith(real_temp + os.sep) and real_path != real_temp:
        raise HTTPException(status_code=400, detail="Nombre de archivo no valido.")

    if not os.path.exists(real_path):
        raise HTTPException(status_code=404, detail="Archivo no encontrado o ya eliminado.")

    background_tasks.add_task(_delete_file_later, real_path, 60)

    return FileResponse(
        real_path,
        media_type="image/jpeg",
        filename=f"metaprivacy_sanitized_{safe_name}",
    )
