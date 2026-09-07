import docx
from docx.shared import Pt, Inches
from docx.enum.text import WD_ALIGN_PARAGRAPH

def create_report():
    doc = docx.Document()

    # Title
    title = doc.add_heading('PROYECTO DE PROGRAMACION GRAFICA Y MULTIMEDIA II\nINFORME DEL SISTEMA DE GESTIÓN FUNDACIÓN UNIFRANZ', 0)
    title.alignment = WD_ALIGN_PARAGRAPH.CENTER

    # 1. INTRODUCCIÓN
    doc.add_heading('1. INTRODUCCIÓN', level=1)
    doc.add_paragraph(
        "En la actualidad, la gestión de donaciones, voluntariado y administración de recursos constituye un desafío clave "
        "para las organizaciones sin fines de lucro. La Fundación UNIFRANZ ha consolidado su presencia en el ámbito social "
        "mediante proyectos dirigidos a comunidades vulnerables en Bolivia. Este software corresponde al Proyecto Integrador "
        "de la carrera, estructurado para ofrecer una plataforma inteligente basada en Agentes Inteligentes, capaz de automatizar "
        "la captura y el seguimiento de cada donación, y coordinar la asignación de voluntarios según sus habilidades y disponibilidad."
    )
    doc.add_paragraph(
        "El proyecto se despliega en un contexto de transformación digital, donde la trazabilidad y la eficiencia operativa "
        "son pilares fundamentales para maximizar el alcance de las acciones de la fundación, mejorando la toma de decisiones "
        "mediante tecnologías gráficas e interactivas avanzadas."
    )

    # 2. PLANTEAMIENTO DEL PROBLEMA
    doc.add_heading('2. PLANTEAMIENTO DEL PROBLEMA', level=1)
    doc.add_paragraph(
        "La Fundación UNIFRANZ desarrolla distintas actividades relacionadas con campañas sociales, recepción de donaciones "
        "y coordinación de voluntarios. Sin embargo, gran parte de estos procesos se realiza de manera separada y mediante registros "
        "manuales y desorganizados que no mantienen una organización uniforme, lo que dificulta el control adecuado de la información."
    )
    doc.add_paragraph(
        "Actualmente, el seguimiento de donaciones y la asignación de tareas demandan una elevada carga operativa, generando "
        "retrasos, inconsistencias y dificultades para disponer de información actualizada. Este sistema resuelve dicha problemática "
        "al integrar una plataforma centralizada y visual, la cual automatiza la logística a través de agentes inteligentes y ofrece "
        "dashboards en tiempo real. Esto es vital para garantizar la transparencia de los aportes y eficientizar la respuesta de la "
        "fundación ante situaciones críticas."
    )

    # 3. OBJETIVOS
    doc.add_heading('3. OBJETIVOS', level=1)
    
    doc.add_heading('3.1. Objetivo General', level=2)
    doc.add_paragraph(
        "Desarrollar un sistema web interactivo para la gestión de donaciones, voluntariado y actividades administrativas "
        "en la Fundación UNIFRANZ, incorporando componentes de programación gráfica, agentes inteligentes y elementos multimedia, "
        "orientados a optimizar la asignación de recursos y mejorar la toma de decisiones estratégicas mediante interfaces visuales de alto rendimiento."
    )

    doc.add_heading('3.2. Objetivos Específicos', level=2)
    doc.add_paragraph("1. Analizar los procesos y requerimientos para el registro de donaciones, gestión de usuarios y trazabilidad del voluntariado.")
    doc.add_paragraph("2. Diseñar la arquitectura de información y la experiencia de usuario (UI/UX) mediante wireframes que optimicen la interacción gráfica.")
    doc.add_paragraph("3. Desarrollar el backend integrando Django, bases de datos (PostgreSQL) y el ecosistema de inteligencia artificial (LangGraph) para automatizaciones.")
    doc.add_paragraph("4. Implementar los componentes gráficos avanzados (Three.js, Chart.js, React Canvas) y multimedia (audio y video) en el frontend.")
    doc.add_paragraph("5. Desplegar y evaluar el sistema en su Hito 4 validando la trazabilidad de operaciones a través de dashboards dinámicos y métricas de desempeño.")

    # 4. ARQUITECTURA Y ORGANIZACIÓN DEL SISTEMA
    doc.add_heading('4. ARQUITECTURA Y ORGANIZACIÓN DEL SISTEMA', level=1)

    doc.add_heading('4.1. Estructura General del Sistema', level=2)
    doc.add_paragraph(
        "El sistema adopta una arquitectura de microservicios y diseño desacoplado (cliente-servidor):\n"
        "• Lado del cliente (Frontend): Implementado con React.js y Tailwind CSS. Gestiona las interfaces responsivas, la carga de dashboards (Chart.js), "
        "animaciones de interfaz (Framer Motion) y visualizaciones 3D (React Three Fiber). Mantiene el estado interactivo para donantes, "
        "voluntarios y coordinadores.\n"
        "• Lado del servidor (Backend): Construido sobre Django (Python) y PostgreSQL (con pgvector). Maneja la lógica de negocio, "
        "autenticación JWT, gestión de base de datos relacional y orquesta un sistema Multi-Agente (Asistente IA) basado en LangGraph y modelos de lenguaje local."
    )

    doc.add_heading('4.2. Protocolo de Comunicación y Uso de API REST', level=2)
    doc.add_paragraph(
        "El mecanismo de comunicación entre el frontend y el backend se fundamenta en un conjunto de APIs REST desarrolladas con "
        "Django REST Framework. El Frontend realiza peticiones asíncronas HTTP/HTTPS a los endpoints expuestos, consumiendo o "
        "enviando datos estructurados en formato JSON. Esta arquitectura garantiza un intercambio seguro (protegido mediante "
        "tokens JWT SimpleJWT y validaciones CORS) permitiendo la fluidez necesaria para que las representaciones gráficas se "
        "rendericen sin retardos."
    )

    doc.add_heading('4.3. Requerimientos de Rendimiento y Compatibilidad', level=2)
    doc.add_paragraph(
        "Para garantizar una experiencia inmersiva, el sistema exige estabilizar el renderizado de gráficos avanzados y modelos "
        "Canvas/3D en el Frontend a 60 FPS constantes. Los componentes como Dashboards deben cargarse completamente en menos "
        "de 5 segundos (RNF7) gestionando las peticiones mediante paginación o índices de BD. El aplicativo web responsivo será "
        "totalmente compatible con Google Chrome, Safari, Mozilla Firefox y Edge, soportando además dispositivos móviles."
    )

    # 5. APARTADO DE PROGRAMACIÓN GRÁFICA Y MULTIMEDIA
    doc.add_heading('5. APARTADO DE PROGRAMACIÓN GRÁFICA Y MULTIMEDIA', level=1)

    doc.add_heading('5.1. Justificación Técnica del Entorno Visual', level=2)
    doc.add_paragraph(
        "Un entorno gráfico enriquecido ofrece un valor agregado indispensable frente a los formularios estáticos "
        "porque permite procesar rápidamente altos volúmenes de datos. La gestión de inventarios y donaciones requiere "
        "dashboards visuales (barras, donas, proyecciones de tendencias) para la correcta toma de decisiones, mientras "
        "que las microanimaciones en el entorno reducen la fricción cognitiva del voluntario y donante, aumentando la "
        "retención y confianza hacia la Fundación."
    )

    doc.add_heading('5.2. Diseño Conceptual y Wireframes de la Interfaz', level=2)
    doc.add_paragraph(
        "El sistema incluye un dashboard unificado ('Mi Actividad') donde los donantes y voluntarios pueden ver su historial, "
        "sus aportes físicos, monetarios y tareas asignadas. La arquitectura de información propone una navegación de menús "
        "laterales colapsables con vistas modales para interacciones profundas.\n"
        "Los esquemas interactivos incluyen patrones modernos como arrastrar y soltar (Drag and Drop para flujos tipo Kanban), "
        "y exploración táctil en mapas (Google Maps API / Leaflet) para la logística de recolección de donaciones. La "
        "paleta de colores implementa tonos azules (confianza) combinados con indicadores semánticos (verde éxito, naranja "
        "advertencia, rojo emergencia), garantizando contraste accesible para todo público."
    )

    doc.add_heading('5.3. Componentes Gráficos Avanzados Implementados', level=2)
    doc.add_paragraph(
        "1. Chart.js (react-chartjs-2): Se utiliza para la generación de dashboards interactivos y analíticas de la "
        "fundación, permitiendo cruzar datos de recaudación versus metas en gráficas de área, líneas y pastel.\n"
        "2. React Three Fiber (@react-three/fiber y drei): Librería para incorporar gráficos 3D basados en Three.js; se "
        "emplea para presentar visualizaciones interactivas de empaquetado logístico, aportes y la visualización 3D del almacén.\n"
        "3. Rive / React Canvas (@rive-app/react-canvas): Implementación nativa sobre la API de Canvas para brindar "
        "animaciones micro-interactivas vectoriales (carga de información, feedback tras donación exitosa) sin sobrecargar el DOM."
    )

    doc.add_heading('5.4. Componentes Multimedia Integrados', level=2)
    doc.add_paragraph(
        "1. Audio Interactivo (Alertas Sonoras): El sistema lanza notificaciones de audio asíncronas para el administrador y "
        "coordinadores cuando se reciben solicitudes de ayuda urgentes (SOS) o confirmaciones de donaciones de alto valor.\n"
        "2. Reproductor de Video Controlado por Lógica: Integrado en la zona de inducción para voluntarios, el sistema "
        "reproduce videos institucionales que no pueden ser 'adelantados' por el usuario; solo al concluir la visualización el "
        "sistema dispara un evento en React para desbloquear el cuestionario o certificar la capacitación."
    )

    doc.add_heading('5.5. Flujo de Datos e Integración Gráfica', level=2)
    doc.add_paragraph(
        "El pipeline inicia en el Backend (por ejemplo, el Agente de Donaciones aprueba un aporte). Esta variable "
        "actualizada viaja en JSON al estado global del Frontend (React). Al detectar el cambio de estado, el "
        "componente gráfico (ej: Chart.js) repinta su segmento elevando el total de la meta. De igual manera, "
        "la confirmación desencadena una microanimación (Canvas) de éxito en la pantalla del donante y reproduce el audio "
        "de notificación, generando un ciclo de retroalimentación gráfica y multimedia instantáneo y sin recargar la página."
    )

    # 6. RESULTADOS OPERATIVOS ESPERADOS (FINALIZACIÓN HITO 4)
    doc.add_heading('6. RESULTADOS OPERATIVOS ESPERADOS (FINALIZACIÓN HITO 4)', level=1)
    doc.add_paragraph(
        "Al concluir el Hito 4, el software estará 100% operativo en sus módulos críticos: Gestión de Usuarios (Autenticación), "
        "Gestión y Registro de Donaciones (Ciclo de Vida), Panel de Coordinación de Voluntarios, y Dashboards Estadísticos.\n"
        "Los usuarios podrán manipular directamente los mapas interactivos y reportes visuales; y los coordinadores podrán generar "
        "asignaciones automatizadas, alcanzando el alcance técnico total de la asignatura y consolidando una herramienta lista para "
        "la migración de datos reales de la fundación."
    )

    # 7. ANÁLISIS DE RIESGOS Y COMPLEJIDAD TÉCNICA
    doc.add_heading('7. ANÁLISIS DE RIESGOS Y COMPLEJIDAD TÉCNICA', level=1)
    doc.add_paragraph(
        "Riesgo: Caídas de frames en el renderizado 3D.\nMitigación: Optimizar geometría y usar 'lazy loading' en modelos React Three Fiber.\n"
        "Riesgo: Latencia de las consultas al API y recarga pesada de Dashboards.\nMitigación: Implementar estrategias de paginación en Django, "
        "y optimización de consultas SQL (select_related, prefetch_related).\n"
        "Riesgo: Desincronización en las transiciones de estados (Canvas) con la respuesta del servidor.\nMitigación: Control de estado "
        "optimista en React."
    )

    # 8. CONCLUSIONES Y RECOMENDACIONES
    doc.add_heading('8. CONCLUSIONES Y RECOMENDACIONES', level=1)
    doc.add_paragraph(
        "El diseño estructurado del sistema demuestra que la sinergia entre una arquitectura de microservicios, el uso "
        "de agentes inteligentes y el despliegue de componentes gráficos interactivos eleva significativamente el nivel "
        "de eficiencia, usabilidad y transparencia operativa de la Fundación UNIFRANZ."
    )
    doc.add_paragraph(
        "Se recomienda asegurar pruebas de estrés (carga) para validar la fluidez de los componentes multimedia cuando "
        "múltiples usuarios accedan concurrentemente, así como implementar políticas de cache agresivas para recursos "
        "gráficos en producción."
    )

    # 9. GLOSARIO DE TÉRMINOS TÉCNICOS
    doc.add_heading('9. GLOSARIO DE TÉRMINOS TÉCNICOS', level=1)
    doc.add_paragraph("• API REST: Interfaz de transferencia de estado representacional; protocolo estructurado para comunicación backend-frontend.")
    doc.add_paragraph("• Dashboard: Panel de control visual interactivo que consolida indicadores de negocio y operativos.")
    doc.add_paragraph("• WebGL: Especificación para renderizar gráficos en 3D interactivos dentro del navegador sin plugins.")
    doc.add_paragraph("• FPS (Frames Per Second): Medida de rendimiento visual, donde 60 FPS asegura una interacción fluida.")
    doc.add_paragraph("• Canvas API: Medio de dibujo de HTML5 usado por librerías (Rive) para animaciones vectoriales dinámicas en tiempo real.")

    # 10. REFERENCIAS BIBLIOGRÁFICAS
    doc.add_heading('10. REFERENCIAS BIBLIOGRÁFICAS', level=1)
    doc.add_paragraph("1. Documentación Institucional - Fundación UNIFRANZ. (2025). Perfil de Proyecto de Grado: 'Sistema de Gestión Web con Agentes Inteligentes'.")
    doc.add_paragraph("2. React documentation. (2025). Recuperado de https://react.dev")
    doc.add_paragraph("3. Three.js documentation. (2025). Recuperado de https://threejs.org/docs/")
    doc.add_paragraph("4. Django Software Foundation. (2025). Recuperado de https://docs.djangoproject.com/")
    doc.add_paragraph("5. Chart.js (2025). Recuperado de https://www.chartjs.org/")

    doc.save('Informe_Fundacion_Unifranz.docx')
    print("Document successfully created!")

if __name__ == "__main__":
    create_report()
