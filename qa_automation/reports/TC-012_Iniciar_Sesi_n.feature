Feature: Iniciar Sesión

  Escenario: Iniciar Sesión con Credenciales Correctas

    Dado que estoy en la página de inicio de sesión
    Cuando inicie sesión con el correo electrónico "admin@gmail.com" y la contraseña "123456"
    Entonces debería ver un mensaje de inicio de sesión exitoso

  Pasos:
  - Dado que estoy en la página de inicio de sesión
  - Cuando inicie sesión con el correo electrónico "admin@gmail.com" y la contraseña "123456"
  - Entonces debería ver un mensaje de inicio de sesión exitoso