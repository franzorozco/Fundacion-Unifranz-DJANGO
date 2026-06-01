Feature: Creación de Cuenta y Inicio de Sesión

  Scenario: Crear una cuenta y iniciar sesión
    Given que estoy en la página de registro
    When creo una cuenta con los datos correctos
    Then la cuenta se crea exitosamente
    And la cuenta se muestra en la lista de cuentas

  Scenario: Iniciar sesión con la cuenta creada
    Given que estoy en la página de inicio de sesión
    When inicio sesión con la cuenta creada
    Then la sesión se inicia exitosamente

  Scenario: Cerrar sesión
    Given que estoy en la página de inicio de sesión
    When cierro sesión
    Then la sesión se cierra exitosamente