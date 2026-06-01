Feature: Registro de Nueva Cuenta y Inicio de Sesión

  Scenario: Crear una cuenta y iniciar sesión con éxito

    Given que estoy en la página de registro
    When creo una cuenta con nombre de usuario, correo electrónico y contraseña válidas
    Then la cuenta se crea correctamente

    Given que estoy en la página de inicio de sesión
    When inicio sesión con el correo electrónico y contraseña válidas
    Then la sesión se inicia correctamente

    Given que estoy en la página de inicio de sesión
    When cierro sesión
    Then la sesión se cierra correctamente

    Given que estoy en la página de inicio de sesión
    When valido que el inicio de sesión fue exitoso
    Then el inicio de sesión fue exitoso