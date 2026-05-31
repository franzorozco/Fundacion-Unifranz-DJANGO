Feature: Validación de Página de Inicio

  Como usuario
  Quiero que la página de inicio se cargue correctamente sin errores
  Para poder acceder a la información necesaria

  Scenario: Validación de Página de Inicio

    Given La página de inicio está disponible
    When Se intenta abrir la página de inicio
    Then La página de inicio se cargó correctamente sin errores
    And El estado de la prueba es "PASA"