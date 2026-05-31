Feature: Problemas de Comunicación con la IA

  Como usuario que intenta comunicarse con la IA
  Quiero verificar que la IA esté disponible y funcione correctamente
  Para poder utilizar sus servicios sin problemas

Scenario: Intentar comunicarse con la IA

  Given que estoy intentando comunicarme con la IA
  When intento establecer conexión con la IA
  Then debería establecerse conexión con la IA
  And debería poder comunicarme con la IA sin problemas
  But debería obtener un fallo crítico de comunicación con la IA
  And el estado de la prueba debería ser FALLA
  And debería tener evidencia de la falla en la carpeta E:\django\Fundacion_con_Django\qa_automation\reports