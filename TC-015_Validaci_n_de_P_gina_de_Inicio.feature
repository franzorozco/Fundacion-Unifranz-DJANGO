Feature: Validación de Página de Inicio

  Scenario: Inicia la página y verifica su carga correcta
    Given La página de inicio está disponible
    When Se carga la página de inicio
    Then La página de inicio se carga correctamente con todos los elementos visibles
    And No se presentan errores en la carga de la página
    And La página se muestra con la evidencia de la carga correcta en "E:\\django\\Fundacion_con_Django\\qa_automation\\reports\\evidencia_FINAL_exito.png"