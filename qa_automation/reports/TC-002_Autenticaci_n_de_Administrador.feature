Feature: Autenticación de Administrador

  Scenario: Iniciar sesión con credenciales válidas
    Given Estoy en la página de inicio de sesión
    When Iniciar sesión con el correo electrónico "admin@gmail.com"
    And Ingresar la contraseña "123456"
    Then La sesión se inicia correctamente
    And No se presentan errores
    And El estado de la prueba es "PASA"