/** Local catalog of Chilean account/card institutions; CMF registers consulted 2026-12-18.
 * Codes are Minori's namespaced identifiers, not Okaname identifiers. Brands are distinct
 * choices where their products should not automatically inherit an issuer's benefits. */
export type InstitutionGroup = 'banks' | 'cooperatives' | 'credit' | 'prepaid' | 'brands' | 'compensation';
export interface Institution { code:string; name:string; group:InstitutionGroup; aliases:readonly string[] }
export const institutionGroups: Record<InstitutionGroup,string> = {
  banks:'Bancos',cooperatives:'Cooperativas de ahorro y crédito',credit:'Tarjetas y emisores de crédito',prepaid:'Billeteras digitales y prepago',brands:'Marcas y servicios financieros',compensation:'Cajas de compensación',
};
const cmf=(code:string,name:string,group:InstitutionGroup,...aliases:string[]):Institution=>({code:'cl-cmf:'+code,name,group,aliases});
const brand=(code:string,name:string,...aliases:string[]):Institution=>({code:'cl-brand:'+code,name,group:'brands',aliases});
const compensation=(code:string,name:string):Institution=>({code:'cl-ccaf:'+code,name,group:'compensation',aliases:['Caja de Compensación de Asignación Familiar','CCAF']});
export const institutions: readonly Institution[] = [
  cmf('001','Banco de Chile','banks','Banco Edwards','Citibank','CrediChile','Atlas'),
  cmf('009','Banco Internacional','banks'),
  cmf('012','BancoEstado','banks','Banco del Estado de Chile','CuentaRUT'),
  cmf('014','Scotiabank','banks','Scotiabank Chile','Banco Desarrollo'),
  cmf('016','Bci','banks','Banco de Crédito e Inversiones','TBanc','Banco Nova'),
  cmf('028','Banco BICE','banks','Banco Security'),
  cmf('031','HSBC Bank Chile','banks'),
  cmf('037','Banco Santander','banks','Santander Chile','Banefe'),
  cmf('039','Banco Itaú','banks','Itaú Corpbanca','Corpbanca'),
  cmf('041','JP Morgan Chase Bank','banks'),
  cmf('051','Banco Falabella','banks','CMR Falabella'),
  cmf('053','Banco Ripley','banks','Tarjeta Ripley'),
  cmf('055','Banco Consorcio','banks'),
  cmf('059','Banco BTG Pactual Chile','banks'),
  cmf('060','China Construction Bank','banks','Agencia en Chile'),
  cmf('061','Bank of China','banks','Agencia en Chile'),
  cmf('062','Tanner Banco Digital','banks','Banco Tanner'),
  cmf('063','Tenpo Bank Chile','banks','Banco Tenpo'),
  cmf('671','Coocretal','cooperatives','Cooperativa de Ahorro y Crédito Talagante'),
  cmf('672','Coopeuch','cooperatives'),
  cmf('673','Oriencoop','cooperatives','Cooperativa de Ahorro y Crédito Oriente'),
  cmf('674','Capual','cooperatives','Cooperativa de Ahorro y Crédito Unión Aérea'),
  cmf('675','Detacoop','cooperatives','Cooperativa de Ahorro y Crédito El Detallista'),
  cmf('676','Ahorrocoop','cooperatives','Cooperativa Ahorrocoop Diego Portales'),
  cmf('677','Coonfia','cooperatives','Cooperativa Nacional para la Familia'),
  cmf('689','Tarjeta ABCDin (Cofisa)','credit','Créditos Organización y Finanzas','Cofisa','ABC Din'),
  cmf('718','FISO','credit'),
  cmf('697','Tarjeta abc / La Polar','credit','Inversiones LP','Tarjeta La Polar','Visa La Polar','prepago'),
  cmf('708','Tarjeta Hites','credit','Inversiones y Tarjetas'),
  cmf('2527','Matic Kard','credit','Salcobrand','Preunic'),
  cmf('707','Solventa Tarjetas','credit','Cruz Verde'),
  cmf('699','Tricot (Tricard)','credit','Tricard','Tricot Visa','prepago'),
  cmf('288','Unicard','credit'),
  cmf('741','Copec Pay','prepaid','Compañía Emisora de Medios de Pago Digitales','CMPD'),
  cmf('764','Fintoc Pagos','prepaid'),
  cmf('746','Fintual Prepago','prepaid'),
  cmf('738','Global66 (Global Card)','prepaid','Global Card','Global 66'),
  cmf('739','Haulmer Prepago','prepaid','Digital Payments Prepago'),
  cmf('732','Tapp (Los Andes)','prepaid','Los Andes Tarjetas de Prepago','Caja Los Andes'),
  cmf('875','Mercado Pago','prepaid','Mercado Pago Emisora','Mercadopago'),
  cmf('747','Metro Emisora de Medios de Pago','prepaid','Metro Muv','MetroMuv'),
  cmf('882','Pomelo Tech Chile','prepaid'),
  cmf('743','Prex Chile','prepaid','Prex'),
  cmf('729','Prepago Los Héroes','prepaid','Sociedad Emisora de Tarjetas Los Héroes'),
  cmf('744','SumUp Chile Blue','prepaid','Sum Up'),
  cmf('730','Tenpo','prepaid','Tenpo Payments','Tarjeta Tenpo','crédito'),
  brand('machbank','MACHBANK','MACH','Bci'),
  brand('dale','Dale Coopeuch','Dale'),
  brand('lider-bci','Lider Bci','Líder Bci','Servicios Financieros y Administración de Créditos Comerciales'),
  brand('cencosud-scotiabank','Cencosud Scotiabank','Tarjeta Cencosud','Jumbo','Paris','Easy'),
  compensation('los-andes','Caja Los Andes'),
  compensation('los-heroes','Caja Los Héroes'),
  compensation('la-araucana','Caja La Araucana'),
  compensation('18-septiembre','Caja 18 de Septiembre'),
];

export const normalizeInstitutionText=(value:string)=>value.normalize('NFD').replace(/\p{M}/gu,'').toLocaleLowerCase('es-CL').replace(/[^a-z0-9]+/g,' ').trim();
export function searchInstitutions(query:string): Institution[]{
  const normalized=normalizeInstitutionText(query);
  return institutions.filter(institution=>{
    const text=normalizeInstitutionText([institution.name,...institution.aliases,institutionGroups[institution.group]].join(' '));
    return normalized.split(' ').every(word=>text.includes(word));
  }).sort((a,b)=>Object.keys(institutionGroups).indexOf(a.group)-Object.keys(institutionGroups).indexOf(b.group)||a.name.localeCompare(b.name,'es-CL'));
}
export const institutionByCode=(code?:string)=>institutions.find(institution=>institution.code===code);
