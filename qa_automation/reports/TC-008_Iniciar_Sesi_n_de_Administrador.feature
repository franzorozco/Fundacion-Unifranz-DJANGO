Feature: Iniciar Sesión de Administrador

  Como administrador del sistema
  Quiero iniciar sesión con mis credenciales válidas
  Para acceder al sistema

  Scenario: Iniciar Sesión de Administrador

    Given que estoy en la página de inicio de sesión
    When inicio sesión con el correo electrónico "admin@gmail.com" y la contraseña "123456"
    Then la sesión se inicia exitosamente
    And se muestra el mensaje "Iniciar sesión exitosa"

    Given que estoy en la página de inicio de sesión
    When cierro la sesión
    Then la sesión se cierra exitosamente
    And se muestra el mensaje "Cerrar sesión exitosa"