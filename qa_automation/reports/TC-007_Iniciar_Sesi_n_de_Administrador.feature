Feature: Iniciar Sesión de Administrador

  Como administrador del sistema
  Quiero iniciar sesión con éxito
  Para acceder al sistema

  Scenario: Iniciar Sesión de Administrador

    Given Estoy en la página de inicio del sistema
    When Inicio sesión con el correo electrónico "admin@gmail.com" y la contraseña "123456"
    Then La sesión se inicia con éxito
    And Estoy logueado en el sistema

    Given Estoy logueado en el sistema
    When Cierro sesión
    Then La sesión se cierra con éxito
    And Estoy desconectado del sistema