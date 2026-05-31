Feature: Registro de Usuario
  Como usuario
  Quiero registrarme en la página
  Para poder acceder a mis datos personales

  Scenario: Registro exitoso
    Given que estoy en la página de registro
    When inicio el proceso de registro
    Then se debe mostrar el primer paso lógico para iniciar el proceso
    And se muestra el elemento 'Crear cuenta gratis' (qa-el-13)
    When ingreso nombre de usuario
    Then se debe mostrar el campo 'Nombre de usuario' (qa-el-10)
    And puedo ingresar el valor 'testuser123'
    When ingreso correo electrónico
    Then se debe mostrar el campo 'Correo electrónico' (qa-el-11)

  Scenario: Registro fallido
    Given que estoy en la página de registro
    When inicio el proceso de registro
    Then se debe mostrar el primer paso lógico para iniciar el proceso
    And se muestra el elemento 'Crear cuenta gratis' (qa-el-13)
    When ingreso nombre de usuario
    Then se debe mostrar el campo 'Nombre de usuario' (qa-el-10)
    And puedo ingresar el valor 'testuser123'
    When ingreso correo electrónico
    Then la página se ha cerrado