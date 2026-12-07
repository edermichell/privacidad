'use strict';
// Definición de los módulos (tablas) del sistema. El servidor crea las tablas
// a partir de aquí y la interfaz genera formularios y listados automáticamente.

// Catálogo de cuentas propio de la empresa (México). La columna «agrupador» es el nivel mayor del
// código agrupador del SAT (Anexo 24) que el contador usa para la contabilidad electrónica.
const CAT = {
  venta: '4101 Venta de juegos y apps',
  iap: '4102 Compras dentro de la app',
  ads: '4103 Publicidad in-app (Ads)',
  servicios: '4104 Servicios de desarrollo',
  licencias: '4105 Licencias y regalías',
  productos_fin: '4201 Productos financieros',
  otros_ing: '4299 Otros ingresos',
  sueldos: '6101 Sueldos y salarios',
  cuotas: '6102 Cuotas IMSS, INFONAVIT y SAR',
  isn: '6103 Impuesto sobre nómina (ISN)',
  honorarios: '6104 Honorarios',
  impuestos: '6105 Impuestos y derechos',
  arrendamiento: '6106 Arrendamiento',
  seguros: '6107 Seguros y fianzas',
  servicios_gen: '6108 Servicios (internet, luz, hosting)',
  legales: '6109 Gastos legales y notariales',
  mantenimiento: '6110 Mantenimiento y equipo',
  software: '6111 Software, licencias y assets',
  comisiones: '6112 Comisiones de tiendas (Play/App Store)',
  marketing: '6113 Publicidad y marketing',
  diversos: '6199 Diversos',
  financieros: '7010 Gastos financieros y bancarios',
};
const CAT_INGRESO = [CAT.venta, CAT.iap, CAT.ads, CAT.servicios, CAT.licencias, CAT.productos_fin, CAT.otros_ing];
const CAT_GASTO = [CAT.sueldos, CAT.cuotas, CAT.isn, CAT.honorarios, CAT.impuestos, CAT.arrendamiento, CAT.seguros, CAT.servicios_gen, CAT.legales,
  CAT.mantenimiento, CAT.software, CAT.comisiones, CAT.marketing, CAT.diversos, CAT.financieros];
// Nivel mayor del código agrupador del SAT para cada cuenta
const AGRUPADOR = Object.fromEntries([...CAT_INGRESO.map((c) => [c, c === CAT.productos_fin ? '702' : '401']), ...CAT_GASTO.map((c) => [c, c === CAT.financieros ? '701' : '601'])]);

const AREAS = ['Desarrollo', 'Arte y diseño', 'Audio', 'QA / Pruebas', 'Producción', 'Marketing', 'Administración', 'Soporte', 'Otra'];
const HONORARIOS = 'Honorarios (servicios profesionales)';
const ASIMILADOS = 'Asimilados a salarios';
const TIPOS_CONTRATO_LAB = ['Tiempo indeterminado', 'Tiempo determinado', 'Obra determinada', 'Periodo de prueba', 'Capacitación inicial', 'Por temporada', ASIMILADOS, HONORARIOS];
const MEDIOS_PAGO = ['Transferencia', 'Efectivo', 'Tarjeta', 'Cheque', 'Pasarela / Tienda (Play, Unity)', 'Otro'];
const REGIMENES = ['601 General de Ley Personas Morales', '603 Personas Morales con Fines no Lucrativos', '605 Sueldos y Salarios', '606 Arrendamiento',
  '612 Personas Físicas con Actividades Empresariales y Profesionales', '616 Sin obligaciones fiscales', '621 Incorporación Fiscal', '625 Plataformas Tecnológicas',
  '626 Régimen Simplificado de Confianza', 'Extranjero'];

// Traducción de los datos guardados con la versión colombiana (se aplica una sola vez al arrancar)
const PUC = { '4135 Venta de juegos y apps': CAT.venta, '4136 Compras dentro de la app': CAT.iap, '4170 Publicidad in-app (Ads)': CAT.ads, '4155 Servicios de desarrollo': CAT.servicios,
  '4160 Licencias y regalías': CAT.licencias, '4210 Ingresos financieros': CAT.productos_fin, '4250 Otros ingresos': CAT.otros_ing, '5105 Gastos de personal (nómina)': CAT.sueldos,
  '5110 Honorarios': CAT.honorarios, '5115 Impuestos y tasas': CAT.impuestos, '5120 Arrendamientos': CAT.arrendamiento, '5130 Seguros': CAT.seguros,
  '5135 Servicios (internet, energía, hosting)': CAT.servicios_gen, '5140 Gastos legales y notariales': CAT.legales, '5145 Mantenimiento y equipos': CAT.mantenimiento,
  '5160 Software, licencias y assets': CAT.software, '5165 Comisiones de tiendas (Play/App Store)': CAT.comisiones, '5195 Publicidad y marketing': CAT.marketing,
  '5196 Diversos': CAT.diversos, '5305 Gastos financieros y bancarios': CAT.financieros };
const MIGRACIONES = [
  ...['movimientos', 'facturas', 'cuentas_pagar', 'presupuestos'].map((t) => ({ tabla: t, campo: 'categoria', mapa: PUC })),
  { tabla: 'empleados', campo: 'tipo_contrato', mapa: { 'Término indefinido': 'Tiempo indeterminado', 'Término fijo': 'Tiempo determinado', 'Obra o labor': 'Obra determinada', Aprendizaje: 'Capacitación inicial', 'Prestación de servicios': HONORARIOS } },
  { tabla: 'contratos', campo: 'tipo', mapa: { 'Prestación de servicios': 'Servicios profesionales (honorarios)' } },
  { tabla: 'tareas', campo: 'categoria', mapa: { 'Tributaria (DIAN)': 'Fiscal (SAT)', 'Laboral / PILA': 'Laboral (IMSS / INFONAVIT)', 'Cámara de Comercio': 'Corporativa (asambleas, SE)' } },
  { tabla: 'documentos', campo: 'categoria', mapa: { 'Cámara de Comercio': 'Acta constitutiva y poderes', 'RUT / DIAN': 'Constancia de situación fiscal (SAT)', Tributario: 'Fiscal' } },
  { tabla: 'terceros', campo: 'tipo_doc', mapa: { NIT: 'RFC', CC: 'RFC', CE: 'RFC', Extranjero: 'Extranjero (sin RFC)' } },
  { tabla: 'terceros', campo: 'pais', mapa: { Colombia: 'México' } },
  { tabla: 'movimientos', campo: 'medio_pago', mapa: { PSE: 'Transferencia' } },
  { tabla: 'cuentas_pagar', campo: 'medio_pago', mapa: { PSE: 'Transferencia' } },
  { tabla: 'facturas', campo: 'iva_pct', mapa: { 19: '16', 5: '8' } },
  { tabla: 'vacaciones', campo: 'tipo', mapa: { 'Compensadas en dinero': 'Pagadas en finiquito' } },
  { tabla: 'prestaciones', campo: 'tipo', mapa: { 'Prima de servicios': 'Otro', Cesantías: 'Otro', 'Intereses sobre cesantías': 'Otro', 'Liquidación final': 'Liquidación' } },
];

const RESOURCES = {
  empleados: {
    label: 'Empleados', singular: 'empleado', icon: '👥',
    title: ['nombres', 'apellidos'], order: 'estado ASC, nombres ASC',
    fields: [
      { k: 'nombres', label: 'Nombre(s)', type: 'text', required: true, list: true },
      { k: 'apellidos', label: 'Apellidos', type: 'text', required: true, list: true },
      { k: 'documento', label: 'CURP', type: 'text', required: true, list: true },
      { k: 'rfc', label: 'RFC', type: 'text' },
      { k: 'nss', label: 'Número de Seguridad Social (NSS)', type: 'text' },
      { k: 'cargo', label: 'Puesto', type: 'text', required: true, list: true },
      { k: 'area', label: 'Área', type: 'select', options: AREAS, list: true, filter: true },
      { k: 'email', label: 'Correo', type: 'email' },
      { k: 'telefono', label: 'Teléfono', type: 'tel' },
      { k: 'direccion', label: 'Domicilio', type: 'text' },
      { k: 'ciudad', label: 'Ciudad / estado', type: 'text' },
      { k: 'codigo_postal', label: 'Código postal (para el CFDI de nómina)', type: 'text' },
      { k: 'fecha_nacimiento', label: 'Fecha de nacimiento', type: 'date' },
      { k: 'fecha_ingreso', label: 'Fecha de ingreso', type: 'date', required: true },
      { k: 'fecha_retiro', label: 'Fecha de baja', type: 'date' },
      { k: 'tipo_contrato', label: 'Tipo de contrato', type: 'select', options: TIPOS_CONTRATO_LAB, def: 'Tiempo indeterminado', list: true, filter: true },
      { k: 'salario', label: 'Sueldo mensual bruto (u honorario mensual)', type: 'money', required: true, list: true },
      { k: 'afore', label: 'AFORE', type: 'text' },
      { k: 'banco', label: 'Banco', type: 'text' },
      { k: 'tipo_cuenta', label: 'Tipo de cuenta', type: 'select', options: ['Nómina / débito', 'Cheques', 'Ahorro', 'Tarjeta de débito'] },
      { k: 'numero_cuenta', label: 'CLABE interbancaria (18 dígitos)', type: 'text' },
      { k: 'contacto_emergencia', label: 'Contacto de emergencia', type: 'text' },
      { k: 'estado', label: 'Estado', type: 'select', options: ['Activo', 'Vacaciones', 'Incapacidad', 'Retirado'], def: 'Activo', list: true, filter: true },
      { k: 'notas', label: 'Notas', type: 'textarea' },
    ],
  },

  vacaciones: {
    label: 'Vacaciones', singular: 'registro de vacaciones', icon: '🏖️',
    title: ['desde'], order: 'desde DESC, id DESC',
    fields: [
      { k: 'empleado_id', label: 'Empleado', type: 'ref', ref: 'empleados', required: true, list: true },
      { k: 'tipo', label: 'Tipo', type: 'select', options: ['Disfrute', 'Pagadas en finiquito'], def: 'Disfrute', list: true },
      { k: 'desde', label: 'Desde', type: 'date', required: true, list: true },
      { k: 'hasta', label: 'Hasta (incluido)', type: 'date', required: true, list: true },
      { k: 'dias_habiles', label: 'Días hábiles', type: 'number', sys: true, list: true },
      { k: 'estado', label: 'Estado', type: 'select', options: ['Solicitada', 'Aprobada', 'Rechazada', 'Disfrutada'], def: 'Aprobada', list: true, filter: true },
      { k: 'nota', label: 'Nota', type: 'textarea' },
      { k: 'solicitada_por', label: 'Solicitada por', type: 'text', sys: true },
    ],
  },

  horas: {
    label: 'Registro de horas', singular: 'registro de horas', icon: '⏱️',
    title: ['fecha'], order: 'fecha DESC, id DESC',
    fields: [
      { k: 'fecha', label: 'Fecha', type: 'date', required: true, def: '@hoy', list: true },
      { k: 'empleado_id', label: 'Empleado', type: 'ref', ref: 'empleados', required: true, list: true },
      { k: 'juego_id', label: 'Juego / proyecto (vacío = trabajo general)', type: 'ref', ref: 'juegos', list: true },
      { k: 'horas', label: 'Horas', type: 'number', required: true, list: true },
      { k: 'actividad', label: 'Actividad', type: 'select', options: ['Programación', 'Arte y diseño', 'Diseño de juego', 'Audio', 'QA / Pruebas', 'Marketing y comunidad', 'Soporte', 'Administración', 'Otra'], def: 'Programación', list: true, filter: true },
      { k: 'nota', label: 'Qué se hizo', type: 'text', list: true },
    ],
  },

  prestaciones: {
    label: 'Prestaciones y liquidaciones', singular: 'prestación', icon: '💼',
    title: ['tipo', 'periodo'], order: 'fecha DESC, id DESC',
    fields: [
      { k: 'tipo', label: 'Tipo', type: 'select', options: ['Aguinaldo', 'Prima vacacional', 'PTU', 'Finiquito', 'Liquidación', 'Otro'], required: true, list: true, filter: true },
      { k: 'periodo', label: 'Periodo', type: 'text', required: true, list: true },
      { k: 'empleado_id', label: 'Empleado', type: 'ref', ref: 'empleados', required: true, list: true },
      { k: 'fecha', label: 'Fecha límite de pago', type: 'date', required: true, list: true },
      { k: 'valor', label: 'Valor', type: 'money', required: true, list: true },
      { k: 'estado', label: 'Estado', type: 'select', options: ['Pendiente', 'Pagada', 'Anulada'], def: 'Pendiente', list: true, filter: true },
      { k: 'fecha_pago', label: 'Fecha de pago', type: 'date' },
      { k: 'notas', label: 'Notas', type: 'textarea' },
      { k: 'detalle', label: 'Detalle del cálculo', type: 'textarea', sys: true },
      { k: 'movimiento_id', label: 'Movimiento', type: 'int', sys: true },
    ],
  },

  terceros: {
    label: 'Clientes y proveedores', singular: 'tercero', icon: '🤝',
    title: ['nombre'], order: 'nombre ASC',
    fields: [
      { k: 'nombre', label: 'Nombre / razón social', type: 'text', required: true, list: true },
      { k: 'tipo', label: 'Tipo', type: 'select', options: ['Cliente', 'Proveedor', 'Cliente y proveedor', 'Publisher / Distribuidor', 'Plataforma', 'Entidad pública', 'Otro'], def: 'Cliente', list: true, filter: true },
      { k: 'tipo_doc', label: 'Tipo de identificación', type: 'select', options: ['RFC', 'Extranjero (sin RFC)'], def: 'RFC' },
      { k: 'identificacion', label: 'RFC / Tax ID', type: 'text', list: true },
      { k: 'regimen_fiscal', label: 'Régimen fiscal (para facturar)', type: 'select', options: REGIMENES },
      { k: 'codigo_postal', label: 'Código postal fiscal', type: 'text' },
      { k: 'contacto', label: 'Persona de contacto', type: 'text' },
      { k: 'email', label: 'Correo', type: 'email', list: true },
      { k: 'telefono', label: 'Teléfono', type: 'tel', list: true },
      { k: 'pais', label: 'País', type: 'text', def: 'México' },
      { k: 'ciudad', label: 'Ciudad', type: 'text', list: true },
      { k: 'direccion', label: 'Dirección', type: 'text' },
      { k: 'notas', label: 'Notas', type: 'textarea' },
    ],
  },

  movimientos: {
    label: 'Movimientos contables', singular: 'movimiento', icon: '📒',
    refsExtra: { terceros: ['tipo_doc', 'identificacion'] },
    title: ['descripcion'], order: 'fecha DESC, id DESC',
    fields: [
      { k: 'fecha', label: 'Fecha', type: 'date', required: true, list: true, def: '@hoy' },
      { k: 'tipo', label: 'Tipo', type: 'select', options: ['Ingreso', 'Gasto'], required: true, def: 'Ingreso', list: true, filter: true },
      { k: 'categoria', label: 'Cuenta / categoría', type: 'select', options: [...CAT_INGRESO, ...CAT_GASTO], groups: { Ingreso: CAT_INGRESO, Gasto: CAT_GASTO }, required: true, list: true, filter: true },
      { k: 'descripcion', label: 'Descripción', type: 'text', required: true, list: true },
      { k: 'tercero_id', label: 'Tercero', type: 'ref', ref: 'terceros', list: true },
      { k: 'juego_id', label: 'Juego / proyecto', type: 'ref', ref: 'juegos' },
      { k: 'valor', label: 'Valor (antes de IVA)', type: 'money', required: true, list: true },
      { k: 'iva', label: 'IVA', type: 'money' },
      { k: 'retencion', label: 'Retención en la fuente', type: 'money' },
      { k: 'medio_pago', label: 'Medio de pago', type: 'select', options: MEDIOS_PAGO, def: 'Transferencia' },
      { k: 'comprobante', label: 'N.º de comprobante / soporte', type: 'text' },
      { k: 'documento_id', label: 'Soporte adjunto (de Documentos)', type: 'ref', ref: 'documentos' },
      { k: 'conciliado', label: 'Conciliado con el banco', type: 'bool' },
      { k: 'notas', label: 'Notas', type: 'textarea' },
      { k: 'origen', label: 'Origen', type: 'text', sys: true },
    ],
  },

  facturas: {
    label: 'Facturación y cobros', singular: 'cobro', icon: '🧾',
    refsExtra: { terceros: ['tipo_doc', 'identificacion', 'direccion', 'ciudad', 'email', 'regimen_fiscal', 'codigo_postal'] },
    title: ['numero'], order: 'fecha DESC, id DESC',
    fields: [
      { k: 'numero', label: 'Número (vacío = automático)', type: 'text', list: true },
      { k: 'fecha', label: 'Fecha de emisión', type: 'date', required: true, def: '@hoy', list: true },
      { k: 'vencimiento', label: 'Fecha de vencimiento', type: 'date', list: true },
      { k: 'tercero_id', label: 'Cliente', type: 'ref', ref: 'terceros', required: true, list: true },
      { k: 'concepto', label: 'Concepto / detalle', type: 'textarea', required: true },
      { k: 'categoria', label: 'Cuenta de ingreso', type: 'select', options: CAT_INGRESO, def: CAT.servicios },
      { k: 'subtotal', label: 'Subtotal', type: 'money', required: true },
      { k: 'iva_pct', label: 'IVA (%)', type: 'select', options: ['0', '8', '16'], def: '16' },
      { k: 'retencion', label: 'ISR / IVA que le retiene el cliente', type: 'money' },
      { k: 'uso_cfdi', label: 'Uso del CFDI', type: 'select', options: ['G03 Gastos en general', 'G01 Adquisición de mercancías', 'I04 Equipo de cómputo y accesorios', 'S01 Sin efectos fiscales', 'CP01 Pagos'], def: 'G03 Gastos en general' },
      { k: 'metodo_pago', label: 'Método de pago', type: 'select', options: ['PUE Pago en una sola exhibición', 'PPD Pago en parcialidades o diferido'], def: 'PUE Pago en una sola exhibición' },
      { k: 'forma_pago', label: 'Forma de pago', type: 'select', options: ['03 Transferencia electrónica de fondos', '01 Efectivo', '02 Cheque nominativo', '04 Tarjeta de crédito', '28 Tarjeta de débito', '99 Por definir'], def: '03 Transferencia electrónica de fondos' },
      { k: 'folio_fiscal', label: 'Folio fiscal (UUID) del CFDI timbrado', type: 'text' },
      { k: 'total', label: 'Total a pagar', type: 'money', sys: true, list: true },
      { k: 'estado', label: 'Estado', type: 'select', options: ['Pendiente', 'Pagada', 'Anulada'], def: 'Pendiente', list: true, filter: true },
      { k: 'fecha_pago', label: 'Fecha de pago', type: 'date' },
      { k: 'notas', label: 'Notas', type: 'textarea' },
      { k: 'movimiento_id', label: 'Movimiento', type: 'int', sys: true },
    ],
  },

  cuentas_pagar: {
    label: 'Cuentas por pagar', singular: 'cuenta por pagar', icon: '📥',
    title: ['numero_factura'], order: "estado = 'Pagada', vencimiento IS NULL OR vencimiento = '', vencimiento ASC",
    fields: [
      { k: 'tercero_id', label: 'Proveedor', type: 'ref', ref: 'terceros', required: true, list: true },
      { k: 'numero_factura', label: 'N.º de factura del proveedor', type: 'text', list: true },
      { k: 'concepto', label: 'Concepto', type: 'text', required: true, list: true },
      { k: 'categoria', label: 'Cuenta de gasto', type: 'select', options: CAT_GASTO, required: true, def: CAT.diversos },
      { k: 'fecha', label: 'Fecha de la factura', type: 'date', required: true, def: '@hoy' },
      { k: 'vencimiento', label: 'Fecha de vencimiento', type: 'date', list: true },
      { k: 'subtotal', label: 'Subtotal', type: 'money', required: true },
      { k: 'iva', label: 'IVA', type: 'money' },
      { k: 'retencion', label: 'ISR / IVA que usted retiene (si es persona física)', type: 'money' },
      { k: 'total', label: 'Total a pagar', type: 'money', sys: true, list: true },
      { k: 'estado', label: 'Estado', type: 'select', options: ['Pendiente', 'Pagada', 'Anulada'], def: 'Pendiente', list: true, filter: true },
      { k: 'fecha_pago', label: 'Fecha de pago', type: 'date' },
      { k: 'medio_pago', label: 'Medio de pago', type: 'select', options: MEDIOS_PAGO, def: 'Transferencia' },
      { k: 'documento_id', label: 'Factura escaneada (de Documentos)', type: 'ref', ref: 'documentos' },
      { k: 'notas', label: 'Notas', type: 'textarea' },
      { k: 'movimiento_id', label: 'Movimiento', type: 'int', sys: true },
    ],
  },

  presupuestos: {
    label: 'Presupuesto', singular: 'línea de presupuesto', icon: '🎯',
    title: ['categoria'], order: 'anio DESC, categoria ASC',
    fields: [
      { k: 'anio', label: 'Año', type: 'int', required: true, list: true, filter: false },
      { k: 'categoria', label: 'Cuenta', type: 'select', options: [...CAT_INGRESO, ...CAT_GASTO], required: true, list: true },
      { k: 'valor_mensual', label: 'Valor mensual presupuestado', type: 'money', required: true, list: true },
      { k: 'notas', label: 'Notas', type: 'text' },
    ],
  },

  contratos: {
    label: 'Contratos', singular: 'contrato', icon: '📝',
    refsExtra: {
      empleados: ['documento', 'rfc', 'cargo', 'direccion', 'ciudad', 'tipo_contrato'],
      terceros: ['tipo_doc', 'identificacion', 'direccion', 'ciudad'],
    },
    title: ['titulo'], order: "fecha_fin IS NULL OR fecha_fin = '', fecha_fin ASC",
    fields: [
      { k: 'titulo', label: 'Título', type: 'text', required: true, list: true },
      { k: 'tipo', label: 'Tipo', type: 'select', options: ['Laboral', 'Servicios profesionales (honorarios)', 'Cliente', 'Proveedor', 'Publishing / Distribución', 'Licencia', 'Confidencialidad (NDA)', 'Cesión de derechos / PI', 'Arrendamiento', 'Societario', 'Otro'], required: true, list: true, filter: true },
      { k: 'empleado_id', label: 'Empleado (si aplica)', type: 'ref', ref: 'empleados' },
      { k: 'tercero_id', label: 'Tercero (si aplica)', type: 'ref', ref: 'terceros' },
      { k: 'contraparte', label: 'Contraparte (texto libre)', type: 'text', list: true },
      { k: 'fecha_inicio', label: 'Fecha de inicio', type: 'date', required: true, list: true },
      { k: 'fecha_fin', label: 'Fecha de terminación', type: 'date', list: true },
      { k: 'valor', label: 'Valor del contrato', type: 'money', list: true },
      { k: 'periodicidad', label: 'Periodicidad de pago', type: 'select', options: ['Único', 'Mensual', 'Quincenal', 'Por entregables', 'Porcentaje / regalías'] },
      { k: 'renovacion_auto', label: 'Renovación automática', type: 'bool' },
      { k: 'objeto', label: 'Objeto del contrato', type: 'textarea' },
      { k: 'documento_id', label: 'Documento firmado', type: 'ref', ref: 'documentos' },
      { k: 'estado', label: 'Estado', type: 'select', options: ['Borrador', 'En firma', 'Vigente', 'Vencido', 'Terminado'], def: 'Vigente', list: true, filter: true },
      { k: 'notas', label: 'Notas', type: 'textarea' },
    ],
  },

  documentos: {
    label: 'Documentos', singular: 'documento', icon: '📁',
    title: ['nombre'], order: 'id DESC', noCreate: true,
    fields: [
      { k: 'nombre', label: 'Nombre', type: 'text', required: true, list: true },
      { k: 'categoria', label: 'Categoría', type: 'select', options: ['Legal / Societario', 'Acta constitutiva y poderes', 'Constancia de situación fiscal (SAT)', 'Contable', 'Fiscal', 'Laboral', 'Contratos', 'Propiedad intelectual', 'Marketing', 'Juegos', 'Bancario', 'Otro'], def: 'Otro', list: true, filter: true },
      { k: 'descripcion', label: 'Descripción', type: 'textarea' },
      { k: 'fecha_vencimiento', label: 'Vence / renovar el', type: 'date', list: true },
      { k: 'archivo_nombre', label: 'Archivo', type: 'text', sys: true, list: true },
      { k: 'archivo_tipo', label: 'Tipo de archivo', type: 'text', sys: true },
      { k: 'archivo_tamano', label: 'Tamaño', type: 'int', sys: true },
      { k: 'archivo_ruta', label: 'Ruta', type: 'text', sys: true, secret: true },
    ],
  },

  juegos: {
    label: 'Juegos y proyectos', singular: 'juego', icon: '🎮',
    title: ['nombre'], order: 'nombre ASC',
    fields: [
      { k: 'nombre', label: 'Nombre', type: 'text', required: true, list: true },
      { k: 'plataforma', label: 'Plataforma', type: 'select', options: ['Android', 'iOS', 'Android e iOS', 'PC', 'Consolas', 'Web', 'Multiplataforma'], def: 'Android', list: true },
      { k: 'estado', label: 'Estado', type: 'select', options: ['Idea / concepto', 'Preproducción', 'En desarrollo', 'Beta / pruebas', 'Publicado', 'Mantenimiento', 'Descontinuado'], def: 'En desarrollo', list: true, filter: true },
      { k: 'genero', label: 'Género', type: 'text' },
      { k: 'motor', label: 'Motor', type: 'select', options: ['Unity', 'Godot', 'Unreal', 'Web / JS', 'Propio', 'Otro'] },
      { k: 'version', label: 'Versión actual', type: 'text', list: true },
      { k: 'fecha_lanzamiento', label: 'Fecha de lanzamiento', type: 'date' },
      { k: 'enlace', label: 'Enlace a la tienda', type: 'url' },
      { k: 'paquete', label: 'ID del paquete (com.ejemplo.juego)', type: 'text' },
      { k: 'unity_game_id', label: 'Game ID de Unity (para los reportes de anuncios)', type: 'text' },
      { k: 'descargas', label: 'Descargas', type: 'int', list: true },
      { k: 'usuarios_activos', label: 'Usuarios activos (mes)', type: 'int' },
      { k: 'calificacion', label: 'Calificación (0-5)', type: 'number', list: true },
      { k: 'monetizacion', label: 'Monetización', type: 'text' },
      { k: 'responsable_id', label: 'Responsable', type: 'ref', ref: 'empleados' },
      { k: 'notas', label: 'Notas / hoja de ruta', type: 'textarea' },
    ],
  },

  campanas: {
    label: 'Campañas de marketing', singular: 'campaña', icon: '📣',
    title: ['nombre'], order: 'fecha_inicio DESC, id DESC',
    fields: [
      { k: 'nombre', label: 'Nombre de la campaña', type: 'text', required: true, list: true },
      { k: 'juego_id', label: 'Juego', type: 'ref', ref: 'juegos', list: true },
      { k: 'canal', label: 'Canal', type: 'select', options: ['Google Ads (UAC)', 'Meta (Facebook / Instagram)', 'TikTok Ads', 'YouTube', 'Unity Ads', 'Influencers / creadores', 'Redes orgánicas', 'Correo', 'Prensa / eventos', 'Otro'], list: true, filter: true },
      { k: 'objetivo', label: 'Objetivo', type: 'select', options: ['Instalaciones', 'Reconocimiento de marca', 'Retención / reactivación', 'Compras in-app', 'Prerregistro', 'Comunidad'] },
      { k: 'fecha_inicio', label: 'Inicio', type: 'date', list: true },
      { k: 'fecha_fin', label: 'Fin', type: 'date' },
      { k: 'presupuesto', label: 'Presupuesto', type: 'money', list: true },
      { k: 'gastado', label: 'Gastado', type: 'money', list: true },
      { k: 'impresiones', label: 'Impresiones', type: 'int' },
      { k: 'clics', label: 'Clics', type: 'int' },
      { k: 'instalaciones', label: 'Instalaciones / conversiones', type: 'int', list: true },
      { k: 'ingresos', label: 'Ingresos atribuidos', type: 'money' },
      { k: 'estado', label: 'Estado', type: 'select', options: ['Planeada', 'Activa', 'Pausada', 'Finalizada'], def: 'Planeada', list: true, filter: true },
      { k: 'notas', label: 'Notas', type: 'textarea' },
    ],
  },

  publicaciones: {
    label: 'Calendario de contenido', singular: 'publicación', icon: '🗓️',
    title: ['titulo'], order: 'fecha ASC, id ASC',
    fields: [
      { k: 'fecha', label: 'Fecha', type: 'date', required: true, def: '@hoy', list: true },
      { k: 'red', label: 'Red / canal', type: 'select', options: ['Instagram', 'TikTok', 'YouTube', 'Facebook', 'X (Twitter)', 'Discord', 'Reddit', 'LinkedIn', 'Ficha de Play Store', 'Blog / web'], list: true, filter: true },
      { k: 'juego_id', label: 'Juego', type: 'ref', ref: 'juegos', list: true },
      { k: 'tipo', label: 'Tipo', type: 'select', options: ['Post', 'Video corto', 'Video largo', 'Historia', 'Tráiler', 'Devlog', 'Nota de actualización', 'Concurso / sorteo', 'Transmisión en vivo'] },
      { k: 'titulo', label: 'Título / idea', type: 'text', required: true, list: true },
      { k: 'texto', label: 'Texto / guion', type: 'textarea' },
      { k: 'responsable_id', label: 'Responsable', type: 'ref', ref: 'empleados' },
      { k: 'estado', label: 'Estado', type: 'select', options: ['Idea', 'En producción', 'Programada', 'Publicada'], def: 'Idea', list: true, filter: true },
      { k: 'enlace', label: 'Enlace publicado', type: 'url' },
      { k: 'resultados', label: 'Resultados (vistas, likes…)', type: 'text' },
    ],
  },

  tareas: {
    label: 'Tareas y obligaciones', singular: 'tarea', icon: '✅',
    title: ['titulo'], order: "estado = 'Hecha', fecha_limite IS NULL OR fecha_limite = '', fecha_limite ASC",
    fields: [
      { k: 'titulo', label: 'Tarea', type: 'text', required: true, list: true },
      { k: 'categoria', label: 'Categoría', type: 'select', options: ['Fiscal (SAT)', 'Laboral (IMSS / INFONAVIT)', 'Corporativa (asambleas, SE)', 'Contable', 'Desarrollo', 'Marketing', 'Administrativa', 'Otra'], list: true, filter: true },
      { k: 'fecha_limite', label: 'Fecha límite', type: 'date', list: true },
      { k: 'responsable_id', label: 'Responsable', type: 'ref', ref: 'empleados', list: true },
      { k: 'prioridad', label: 'Prioridad', type: 'select', options: ['Alta', 'Media', 'Baja'], def: 'Media', list: true },
      { k: 'estado', label: 'Estado', type: 'select', options: ['Pendiente', 'En curso', 'Hecha'], def: 'Pendiente', list: true, filter: true },
      { k: 'repetir', label: 'Se repite', type: 'select', options: ['No se repite', 'Mensual', 'Bimestral', 'Trimestral', 'Cuatrimestral', 'Semestral', 'Anual'], def: 'No se repite', list: true },
      { k: 'detalle', label: 'Detalle', type: 'textarea' },
      { k: 'siguiente_id', label: 'Siguiente', type: 'int', sys: true },
    ],
  },
};

module.exports = { RESOURCES, CAT, CAT_INGRESO, CAT_GASTO, AGRUPADOR, HONORARIOS, ASIMILADOS, MIGRACIONES };
