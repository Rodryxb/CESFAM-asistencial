"""
Rutas principales del Sistema Web de Gestión para Farmacia Asistencial (CESFAM).
Expone todos los endpoints bajo `/api/` y `/api/v1/`, y sirve la interfaz web React en `/`.
"""
from pathlib import Path
from django.contrib import admin
from django.http import HttpResponse
from django.shortcuts import redirect
from django.urls import include, path, re_path
from django.views.static import serve

FRONTEND_DIST = Path(__file__).resolve().parent.parent.parent / "frontend" / "dist"


def index_view(request):
    """Sirve la aplicación React compilada (SPA) o redirige a la API REST si aún no está compilada."""
    index_file = FRONTEND_DIST / "index.html"
    if index_file.exists():
        with open(index_file, "r", encoding="utf-8") as f:
            return HttpResponse(f.read(), content_type="text/html")
    return redirect("/api/")


urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/", include("core.urls")),
    path("api/v1/", include("core.urls")),
    # Ruta raíz: sirve la aplicación frontend React
    path("", index_view, name="index"),
    # Assets estáticos de Vite (JS, CSS, imágenes)
    re_path(
        r"^assets/(?P<path>.*)$",
        serve,
        {"document_root": FRONTEND_DIST / "assets"},
    ),
    re_path(
        r"^(?P<path>favicon\.(ico|png))$",
        serve,
        {"document_root": FRONTEND_DIST},
    ),
]
