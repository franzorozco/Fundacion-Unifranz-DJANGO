Feature: Inicio de Sesión de Administrador

  Escenario: Inicio de Sesión Exitoso

    Dado que estoy en la página de inicio de sesión
    Cuando inicio sesión con el correo electrónico "admin@gmail.com" y la contraseña "123456"
    Entonces debería acceder al 'Panel Principal 3D'

    Dado que estoy en la página de inicio de sesión
    Cuando lleno los campos de correo electrónico y contraseña
    Entonces debería acceder a la página de inicio de sesión correctamente

    Dado que estoy en la página de inicio de sesión
    Cuando inicio sesión con el correo electrónico "admin@gmail.com" y la contraseña "123456"
    Entonces debería iniciarse sesión correctamente y acceder al 'Panel Principal 3D'

    Dado que estoy en la página de inicio de sesión
    Cuando lleno los campos de correo electrónico y contraseña
    Cuando inicio sesión con el correo electrónico "admin@gmail.com" y la contraseña "123456"
    Entonces debería acceder al 'Panel Principal 3D' y verificar que se ha iniciado sesión correctamente