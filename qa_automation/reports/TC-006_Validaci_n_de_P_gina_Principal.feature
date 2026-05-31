Feature: Validación de Página Principal

  Como un usuario automatizado
  Quiero validar que la página principal se abre correctamente
  Para asegurar la funcionalidad del sitio web

  Scenario: Abrir página principal con éxito

    Given que se abre la página principal
    When se verifica el objetivo de la prueba
    Then se confirma que el objetivo principal es abrir la página y confirmar que se cargó correctamente
    And se verifica que la prueba ha sido exitosa
    And se captura evidencia de la prueba exitosa
    And se registra el estado de la prueba como "Exitoso"