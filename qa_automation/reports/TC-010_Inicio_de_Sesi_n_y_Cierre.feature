Feature: Inicio de Sesión y Cierre

  Como usuario de la página
  Quiero iniciar sesión con mis credenciales
  Para cerrar sesión correctamente

  Scenario: Inicio de Sesión y Cierre

    Given que estoy en la página de inicio
    When inicio sesión con las credenciales "admin@gmail.com" y "123456"
    Then la sesión se inicia correctamente
    And estoy logueado en la página

    When cierro sesión
    Then la sesión se cierra correctamente
    And estoy desconectado de la página