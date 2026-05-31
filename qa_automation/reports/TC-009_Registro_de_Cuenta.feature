Feature: Registro de Cuenta

  Como usuario
  Quiero registrarme en el sistema
  Para poder iniciar sesión con la cuenta que creé

  Scenario: Registro de Cuenta exitoso

    Given que estoy en la página de registro
    When completo el formulario de registro con nombre de usuario, correo electrónico y contraseña
    And creo la cuenta
    Then se crea la cuenta y se muestra el botón de iniciar sesión
    And la cuenta se ha creado correctamente

  Scenario: Registro de Cuenta con errores

    Given que estoy en la página de registro
    When completo el formulario de registro con campos incompletos
    Then se muestra un error en el formulario de registro
    And la cuenta no se ha creado

  Scenario: Inicio de Sesión con cuenta creada

    Given que estoy en la página de inicio de sesión
    When ingreso los datos de la cuenta creada
    Then se inicia sesión correctamente y se muestra el contenido de la cuenta
    And la sesión se ha iniciado correctamente