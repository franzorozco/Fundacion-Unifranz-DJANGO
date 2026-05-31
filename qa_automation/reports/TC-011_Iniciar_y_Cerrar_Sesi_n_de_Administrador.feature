Feature: Iniciar y Cerrar Sesión de Administrador

  Scenario: Iniciar sesión con credenciales correctas y cerrar sesión
    Given que estoy en la página de inicio
    When inicio sesión con las credenciales "admin@gmail.com" y "123456"
    Then la sesión se inicia con credenciales correctas
    And la sesión se inicia exitosamente
    And no hay defectos

    Given que estoy en la página de inicio
    When cierro sesión
    Then la sesión se cierra exitosamente
    And no hay defectos

    Given que estoy en la página de inicio
    When valido que la sesión se haya cerrado correctamente
    Then la validación es exitosa
    And no hay defectos