'use strict';
// Validación de identificadores mexicanos: RFC, CURP, NSS, CLABE, tarjeta y código postal.
// Cada función devuelve null si el dato es válido, o un mensaje que explica el problema.

const DIC_CURP = '0123456789ABCDEFGHIJKLMNÑOPQRSTUVWXYZ';
const DIC_RFC = '0123456789ABCDEFGHIJKLMN&OPQRSTUVWXYZ Ñ';
const ENTIDADES = 'AS BC BS CC CL CM CS CH DF DG GT GR HG JC MC MN MS NT NL OC PL QT QR SP SL SR TC TS TL VZ YN ZS NE'.split(' ');
const GENERICOS = ['XAXX010101000', 'XEXX010101000'];

const soloDigitos = (v) => String(v ?? '').replace(/[\s-]/g, '');
const mayus = (v) => String(v ?? '').trim().toUpperCase().replace(/\s+/g, '');

function fechaValida(aa, mm, dd) {
  const m = Number(mm), d = Number(dd);
  if (m < 1 || m > 12 || d < 1) return false;
  const dias = new Date(Date.UTC(2000 + Number(aa), m, 0)).getUTCDate(); // 2000 + aa: el 29 de febrero es válido en años bisiestos
  return d <= dias;
}

function digitoRFC(rfc) {
  const base = (rfc.length === 12 ? ' ' + rfc : rfc).slice(0, 12);
  let s = 0;
  for (let i = 0; i < 12; i++) s += DIC_RFC.indexOf(base[i]) * (13 - i);
  const m = s % 11;
  return m === 0 ? '0' : m === 1 ? 'A' : String(11 - m);
}
function rfc(v) {
  const r = mayus(v);
  if (GENERICOS.includes(r)) return null;
  const m = /^([A-ZÑ&]{3,4})(\d{2})(\d{2})(\d{2})([A-Z\d]{2})([A-Z\d])$/.exec(r);
  if (!m) return 'El RFC debe tener 12 caracteres (persona moral) o 13 (persona física): letras iniciales, fecha AAMMDD y homoclave.';
  if (!fechaValida(m[2], m[3], m[4])) return `La fecha del RFC (${m[2]}${m[3]}${m[4]}) no existe.`;
  if (digitoRFC(r) !== m[6]) return `El dígito verificador del RFC ${r} no coincide: revise que esté bien escrito (compárelo con la constancia de situación fiscal).`;
  return null;
}

function digitoCURP(c) {
  let s = 0;
  for (let i = 0; i < 17; i++) s += DIC_CURP.indexOf(c[i]) * (18 - i);
  return String((10 - (s % 10)) % 10);
}
function curp(v) {
  const c = mayus(v);
  const m = /^[A-Z][AEIOUX][A-Z]{2}(\d{2})(\d{2})(\d{2})[HMX]([A-Z]{2})[B-DF-HJ-NP-TV-ZÑ]{3}[A-Z\d]\d$/.exec(c);
  if (!m) return 'La CURP debe tener 18 caracteres: 4 letras, fecha de nacimiento AAMMDD, sexo (H, M o X), entidad, 3 consonantes y 2 caracteres finales.';
  if (!fechaValida(m[1], m[2], m[3])) return `La fecha de nacimiento de la CURP (${m[1]}${m[2]}${m[3]}) no existe.`;
  if (!ENTIDADES.includes(m[4])) return `La clave de entidad «${m[4]}» de la CURP no existe.`;
  if (digitoCURP(c) !== c[17]) return `El dígito verificador de la CURP ${c} no coincide: revise que esté bien escrita (puede consultarla en gob.mx/curp).`;
  return null;
}

// Algoritmo de Luhn: NSS (11 dígitos) y tarjetas
function luhnOk(num) {
  let s = 0;
  for (let i = 0; i < num.length; i++) {
    let d = Number(num[num.length - 1 - i]);
    if (i % 2 === 1) { d *= 2; if (d > 9) d -= 9; }
    s += d;
  }
  return s % 10 === 0;
}
function nss(v) {
  const n = soloDigitos(v);
  if (!/^\d{11}$/.test(n)) return 'El número de seguridad social (NSS) tiene 11 dígitos.';
  if (!luhnOk(n)) return `El dígito verificador del NSS ${n} no coincide: revíselo en la constancia de semanas cotizadas o en el IMSS digital.`;
  return null;
}

function clabe(v) {
  const c = soloDigitos(v);
  if (!/^\d{18}$/.test(c)) return 'La CLABE interbancaria tiene 18 dígitos.';
  const w = [3, 7, 1];
  let s = 0;
  for (let i = 0; i < 17; i++) s += (Number(c[i]) * w[i % 3]) % 10;
  if ((10 - (s % 10)) % 10 !== Number(c[17])) return `El dígito verificador de la CLABE ${c} no coincide: revísela en el estado de cuenta.`;
  return null;
}
// Cuenta de depósito: CLABE de 18 dígitos o tarjeta de débito de 16
function cuentaDeposito(v) {
  const c = soloDigitos(v);
  if (c.length === 16) return luhnOk(c) ? null : `El número de tarjeta ${c.slice(0, 4)}… no es válido.`;
  if (c.length === 18) return clabe(c);
  return 'Escriba la CLABE interbancaria (18 dígitos) o el número de tarjeta de débito (16 dígitos).';
}
// Folio fiscal (UUID) de un CFDI: 8-4-4-4-12 caracteres hexadecimales
const uuidCfdi = (v) => (/^[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12}$/.test(mayus(v)) ? null : 'El folio fiscal (UUID) del CFDI tiene el formato XXXXXXXX-XXXX-XXXX-XXXX-XXXXXXXXXXXX (aparece en la factura del proveedor).');
const codigoPostal = (v) => (/^\d{5}$/.test(soloDigitos(v)) ? null : 'El código postal tiene 5 dígitos.');

// Bancos según los 3 primeros dígitos de la CLABE (los más comunes)
const BANCOS = { '002': 'Banamex', '012': 'BBVA México', '014': 'Santander', '021': 'HSBC', '030': 'BanBajío', '036': 'Inbursa', '044': 'Scotiabank', '058': 'Banregio',
  '072': 'Banorte', '127': 'Banco Azteca', '137': 'BanCoppel', '130': 'Compartamos', '138': 'Ualá', '147': 'Bankaool', '638': 'Nu México', '646': 'STP', '652': 'Credicapital',
  '653': 'Kuspit', '659': 'Opciones Empresariales del Noreste', '722': 'Mercado Pago', '728': 'Spin by OXXO', '106': 'Bank of America', '166': 'Banco del Bienestar' };
const bancoDeClabe = (v) => BANCOS[soloDigitos(v).slice(0, 3)] || '';

module.exports = { uuidCfdi, rfc, curp, nss, clabe, cuentaDeposito, codigoPostal, bancoDeClabe, digitoRFC, digitoCURP, soloDigitos, mayus };
