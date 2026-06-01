Feature: Exploración de la Plataforma de Ayuda

  Como usuario, quiero explorar la plataforma de ayuda para obtener recomendaciones IA personalizadas.

  Escenario: Acceder a la sección de ayuda

    Dado que estoy en la página de inicio
    Cuando accedo a la sección de ayuda
    Entonces debería mostrar la sección de ayuda con recomendaciones IA
    Y debería tener elementos interactivos visibles y texto plano no vacío
    Y no debería haber errores de carga o redirección

  Escenario: Crear cuenta para personalizar recomendaciones IA

    Dado que estoy en la página de inicio
    Cuando intento crear cuenta para personalizar recomendaciones IA
    Entonces debería mostrar la opción de crear cuenta para personalizar recomendaciones IA
    Y debería tener contenido visible y elementos interactivos
    Y no debería haber errores de carga o redirección

  Escenario: Intentar acceder a la sección de recomendaciones IA

    Dado que estoy en la página de inicio
    Cuando intento acceder a la sección de recomendaciones IA
    Entonces debería mostrar la sección de recomendaciones IA personalizadas
    Y no debería haber errores de carga o redirección
    Y no debería haber páginas cerradas