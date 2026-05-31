Feature: Validación de Página de Inicio

  Scenario: Abrir la página de inicio y verificar su carga correcta
    Given La página de inicio está disponible
    When Se intenta abrir la página de inicio
    Then La página de inicio se carga correctamente con elementos visibles
    And No se presentan errores en la carga de la página
    And El estado de la prueba es "PASA"