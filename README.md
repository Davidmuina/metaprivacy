# MetaPrivacy

Plataforma web para el análisis y la sanitización selectiva de metadatos en imágenes digitales.

MetaPrivacy permite a usuarios no técnicos analizar los metadatos incrustados en sus imágenes (EXIF, XMP e IPTC), evaluar el riesgo de privacidad asociado, aplicar una sanitización selectiva mediante perfiles y verificar el resultado antes de compartir la imagen. Todo ello a través de un flujo guiado con ayuda contextual integrada en la interfaz.

Este proyecto se ha desarrollado como Trabajo Fin de Grado del Grado en Ingeniería Informática de la Universidad Internacional de La Rioja (UNIR).

## Características principales

- Extracción de metadatos EXIF, XMP e IPTC.
- Clasificación de la sensibilidad de cada metadato (Alto, Medio, Bajo).
- Evaluación orientativa del riesgo de privacidad mediante un índice de 0 a 100.
- Cuatro perfiles de sanitización: Estricto, Equilibrado, Conservador y Personalizado.
- Verificación posterior con comparación antes/después.
- Tratamiento temporal de los archivos sin almacenamiento persistente.

## Tecnologías

- **Frontend:** React + Vite
- **Backend:** Python + FastAPI
- **Procesamiento de metadatos:** Pillow, piexif, defusedxml

## Estructura del proyecto

```
metaprivacy/
├── backend/          API en FastAPI
│   ├── main.py
│   └── requirements.txt
├── frontend/         Interfaz en React + Vite
│   ├── src/
│   │   ├── App.jsx
│   │   └── main.jsx
│   ├── index.html
│   └── package.json
├── LICENSE
└── README.md
```

## Ejecución en local

### Backend

```bash
cd backend
python -m venv venv
source venv/bin/activate        # En Windows: venv\Scripts\activate
pip install -r requirements.txt
uvicorn main:app --reload --port 8000
```

El backend quedará disponible en `http://127.0.0.1:8000`.

### Frontend

En otra terminal:

```bash
cd frontend
npm install
npm run dev
```

El frontend quedará disponible en `http://localhost:5173`.

## Licencia

Este proyecto se distribuye bajo la licencia MIT. Consulta el archivo `LICENSE` para más información.
