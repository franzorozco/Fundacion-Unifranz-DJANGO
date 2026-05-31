Feature: Iniciar y Cerrar Sesión

  Como usuario de la aplicación
  Quiero iniciar sesión correctamente
  Y cerrar sesión correctamente

  Scenario: Iniciar y Cerrar Sesión

    Given que estoy en la página de inicio
    When inicio sesión correctamente
    Then la sesión se inicia correctamente
    And estoy logueado en la aplicación

    Given que estoy logueado en la aplicación
    When cierro sesión correctamente
    Then la sesión se cierra correctamente
    And no estoy logueado en la aplicación