Feature: Inicio de Sesión

  Scenario: Inicio de Sesión Exitosa
    Given que se inicia la sesión
    When se inicia la sesión con éxito
    Then la sesión se inicia exitosamente
    And no se presentan errores

  Scenario: Inicio de Sesión con Credenciales
    Given que se inicia la sesión con credenciales
    When se inicia la sesión con credenciales
    Then la sesión se inicia con credenciales fallida
    And se presenta un error de selector
    And se muestra la siguiente evidencia en el reporte: E:\\django\\Fundacion_con_Django\\qa_automation\\reports\\evidencia_paso_5.png