// Help texts shown in the "¿Cómo funciona?" panel, one entry per screen.
// Edit freely: plain Spanish, short sentences, concrete examples.
// Each entry: title, intro, examples [{ business, text }], tips [], mistakes [].

export default {
  caja: {
    title: 'La caja',
    intro:
      'Aquí vendes. Toca un producto para sumarlo a la venta, revisa el total y presiona "Cobrar". La venta queda guardada sola en tu balance.',
    examples: [
      { business: 'Pizzería', text: 'Un cliente pide 2 pizzas familiares y 1 bebida: toca 2 veces la pizza, 1 vez la bebida y "Cobrar".' },
      { business: 'Con teclado', text: 'Escribe "piz" en el buscador y presiona Enter: se agrega la primera pizza de la lista.' },
    ],
    tips: [
      'Usa los botones − y + para cambiar cantidades, o escribe el número directo.',
      'En el computador puedes escribir en el buscador y presionar Enter para agregar el producto, sin usar el mouse.',
      'Las pestañas de arriba muestran tus grupos de productos (por ejemplo Pizzas, Bebidas).',
      'Si recargas la página, la venta en curso no se pierde.',
      '"Hoy" muestra las ventas del día. Para anular una venta se pide el PIN del dueño.',
    ],
    mistakes: [
      'Olvidar presionar "Cobrar": si no confirmas, la venta no se guarda.',
      'Los precios no se cambian en la caja: se cambian en Administración → Mis productos.',
    ],
  },

  inicio: {
    title: 'Tu resumen',
    intro:
      'Aquí ves cómo va tu negocio este mes: cuánto vendiste, cuánto gastaste y cuánto te queda (la ganancia).',
    examples: [
      { business: 'Pizzería', text: 'Vendiste $1.200.000 y gastaste $800.000: tu ganancia del mes es $400.000.' },
      { business: 'Tienda de ropa', text: 'Si la ganancia sale en rojo, este mes gastaste más de lo que vendiste.' },
    ],
    tips: [
      'Sigue los "Primeros pasos" para dejar tu negocio listo en pocos minutos.',
      'Usa los botones "Registrar venta" y "Registrar gasto" para anotar el día a día.',
    ],
    mistakes: ['Olvidar anotar gastos pequeños (gas, bolsas, transporte). Sumados, hacen la diferencia.'],
  },

  ventas: {
    title: 'Lo que vendo',
    intro:
      'Aquí anotas tus ventas. Puedes hacerlo venta por venta, o anotar un resumen del día o de la semana, lo que te acomode más.',
    examples: [
      { business: 'Pizzería', text: 'Al final del día anotas: 25 pizzas familiares y 40 bebidas. Eso es un "Resumen del día".' },
      { business: 'Tienda de ropa', text: 'Cada vez que vendes, anotas: 1 polerón y 2 calcetines. Eso es una "Venta individual".' },
      { business: 'Artesanía', text: 'Los domingos anotas todo lo que vendiste en la semana en la feria.' },
    ],
    tips: [
      'Usa las flechas para ver las ventas de otros meses.',
      'Puedes corregir o borrar una venta si te equivocaste.',
    ],
    mistakes: ['Anotar la misma venta dos veces: una como venta individual y otra en el resumen del día.'],
  },

  ventaNueva: {
    title: 'Registrar una venta',
    intro: 'Elige la forma que más te acomode. Las dos sirven igual para calcular tu balance.',
    examples: [
      { business: 'Venta individual', text: 'Para anotar en el momento lo que compra cada cliente.' },
      { business: 'Resumen del día o semana', text: 'Para anotar de una vez cuántas unidades vendiste de cada producto en un período.' },
    ],
    tips: [
      'El precio aparece solo, pero puedes cambiarlo si hiciste un descuento.',
      'En el resumen, deja en 0 los productos que no vendiste.',
      'Un resumen de varios días se cuenta en el mes de su último día.',
    ],
    mistakes: ['Si no ves un producto, primero debes agregarlo en "Mis productos".'],
  },

  gastos: {
    title: 'Lo que gasto',
    intro:
      'Aquí anotas todo lo que pagas para que tu negocio funcione: compras de insumos, sueldos, arriendo, luz, gas, agua y otros.',
    examples: [
      { business: 'Pizzería', text: 'Compraste harina y queso por $85.000: categoría "Insumos / Materias primas".' },
      { business: 'Tienda de ropa', text: 'Pagaste el arriendo del local, $350.000: categoría "Arriendo".' },
      { business: 'Artesanía', text: 'Compraste lana y pintura: "Insumos / Materias primas".' },
    ],
    tips: [
      'Las categorías ordenan tus gastos para que veas en qué se va la plata.',
      'Puedes crear tus propias categorías en "Administrar categorías".',
    ],
    mistakes: ['Mezclar gastos personales (por ejemplo, el supermercado de la casa) con los del negocio.'],
  },

  categorias: {
    title: 'Categorías de gastos',
    intro:
      'Las categorías son grupos para ordenar tus gastos. Ya te dejamos algunas, pero puedes cambiarles el nombre, agregar o desactivar.',
    examples: [
      { business: 'Pizzería', text: 'Podrías agregar "Delivery" o "Envases".' },
      { business: 'Taller o fábrica', text: 'Podrías agregar "Mantención de máquinas".' },
    ],
    tips: ['Desactivar una categoría la esconde al registrar gastos nuevos, pero tus gastos antiguos se mantienen.'],
    mistakes: ['Crear demasiadas categorías. Con 6 a 10 es suficiente para la mayoría de los negocios.'],
  },

  productos: {
    title: 'Mis productos',
    intro: 'Aquí está la lista de lo que vendes, con su precio. Así no tienes que escribir el precio cada vez.',
    examples: [
      { business: 'Pizzería', text: '"Pizza familiar" a $12.990, "Bebida 1,5 L" a $2.500.' },
      { business: 'Tienda de ropa', text: '"Polerón" a $19.990, "Jeans" a $24.990.' },
      { business: 'Artesanía', text: '"Aros de cobre" a $8.000, "Tazón pintado" a $6.500.' },
    ],
    tips: [
      'Usa el precio final, el que paga el cliente.',
      'Si dejas de vender algo, desactívalo en vez de borrarlo: tus ventas antiguas se mantienen.',
    ],
    mistakes: ['Crear el mismo producto dos veces con nombres parecidos.'],
  },

  balance: {
    title: 'Mi balance',
    intro:
      'El balance muestra el resultado del mes: lo que vendiste menos lo que gastaste. Si el número es positivo, ganaste; si es negativo, perdiste.',
    examples: [
      { business: 'Cómo leerlo', text: 'Ingresos $900.000 − Egresos $650.000 = Ganancia $250.000.' },
      { business: 'Para decidir', text: 'Mira qué productos venden más y en qué categoría gastas más.' },
    ],
    tips: [
      'Cambia de mes con las flechas.',
      'El gráfico compara los últimos 6 meses.',
      'Usa "Imprimir" para guardarlo en papel o como PDF.',
    ],
    mistakes: ['Si faltan gastos o ventas por anotar, el balance no será real.'],
  },

  cuenta: {
    title: 'Mi cuenta',
    intro: 'Aquí ves los datos de tu cuenta y puedes cambiar tu contraseña.',
    examples: [],
    tips: [
      'Guarda la dirección de tu negocio en favoritos para entrar más rápido.',
      'Si olvidas tu contraseña, pide al administrador que te ayude.',
    ],
    mistakes: ['Usar una contraseña fácil de adivinar, como 12345678.'],
  },
};
