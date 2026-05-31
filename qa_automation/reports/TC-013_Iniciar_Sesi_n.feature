Feature: Iniciar Sesión
  Como un usuario
  Quiero iniciar sesión con mis credenciales
  Para acceder al sistema

Scenario: Iniciar Sesión con Credenciales Válidas
  Given que estoy en la página de inicio de sesión
  When inicio sesión con el correo "admin@gmail.com" y la contraseña "123456"
  Then la sesión se inicia con éxito