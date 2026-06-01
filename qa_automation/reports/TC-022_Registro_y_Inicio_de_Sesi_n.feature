Feature: Registro y Inicio de Sesión

  Como usuario del sistema
  Quiero poder registrarme y iniciar sesión
  Para poder utilizar las funcionalidades del sistema

  Scenario: Registro y Inicio de Sesión exitoso

    Given que estoy en la página de registro
    When registro una cuenta con nombre de usuario, correo electrónico y contraseña
    Then se crea la cuenta con éxito
    And se completa el formulario de registro con éxito

    Given que estoy registrado en el sistema
    When inicio sesión con las credenciales creadas
    Then se completa el formulario de inicio de sesión con éxito
    And se inicia la sesión con éxito

    Given que estoy iniciado en el sistema
    When cierro la sesión activa
    Then se cierra la sesión con éxito
    And se completa el proceso de cierre de sesión con éxito