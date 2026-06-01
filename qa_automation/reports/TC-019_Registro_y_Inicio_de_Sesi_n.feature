Feature: Registro y Inicio de Sesión

  Como usuario del sistema
  Quiero poder registrarme y iniciar sesión
  Para poder utilizar las funcionalidades del sistema

  Scenario: Registro y Inicio de Sesión exitoso

    Given que estoy en la página de registro
    When registro una cuenta con nombre de usuario, correo electrónico y contraseña
    Then la cuenta se crea exitosamente

  Scenario: Inicio de Sesión fallido

    Given que estoy registrado en el sistema
    When intento iniciar sesión con la cuenta recién creada
    Then el inicio de sesión falla debido a usuario o contraseña incorrectos

  Scenario: Reintentar Inicio de Sesión

    Given que estoy registrado en el sistema y el inicio de sesión falló
    When intento reintentar el inicio de sesión
    Then se produce un error de página cerrada