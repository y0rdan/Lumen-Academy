import type { Locale } from '../types'
export interface ExamDomain {
  name: string
  nameEs: string
  keywords: string[]
}
export interface Certification {
  code: string
  name: string
  nameEs: string
  domains: ExamDomain[]
}
function domain(name: string, nameEs: string, keywords: string[]): ExamDomain {
  return { name, nameEs, keywords: keywords.map((word) => word.toLowerCase()) }
}
export const CERTIFICATIONS: readonly Certification[] = [
  {
    code: 'CISSP',
    name: 'CISSP',
    nameEs: 'CISSP',
    domains: [
      domain('Security and Risk Management', 'Gestión de seguridad y riesgo', ['risk', 'governance', 'policy', 'compliance', 'riesgo', 'gobierno']),
      domain('Asset Security', 'Seguridad de activos', ['asset', 'classification', 'retention', 'activo', 'clasificación']),
      domain('Security Architecture and Engineering', 'Arquitectura e ingeniería de seguridad', ['architecture', 'cryptography', 'modelo', 'cifrado']),
      domain('Communication and Network Security', 'Seguridad de redes y comunicaciones', ['network', 'firewall', 'vpn', 'red', 'segment']),
      domain('Identity and Access Management', 'Gestión de identidad y acceso', ['identity', 'iam', 'mfa', 'authentication', 'identidad', 'acceso']),
      domain('Security Assessment and Testing', 'Evaluación y pruebas de seguridad', ['assessment', 'pentest', 'audit', 'auditoría', 'prueba']),
      domain('Security Operations', 'Operaciones de seguridad', ['incident', 'siem', 'monitoring', 'incidente', 'registro']),
      domain('Software Development Security', 'Seguridad del desarrollo de software', ['sdlc', 'software', 'owasp', 'código', 'desarrollo']),
    ],
  },
  {
    code: 'SY0-701',
    name: 'CompTIA Security+',
    nameEs: 'CompTIA Security+',
    domains: [
      domain('General Security Concepts', 'Conceptos generales de seguridad', ['cia', 'confidentiality', 'integrity', 'availability', 'zero trust', 'confidencialidad', 'integridad', 'disponibilidad']),
      domain('Threats, Vulnerabilities, and Mitigations', 'Amenazas, vulnerabilidades y mitigaciones', ['threat', 'vulnerab', 'malware', 'phishing', 'ransomware', 'amenaza', 'malware']),
      domain('Security Architecture', 'Arquitectura de seguridad', ['architecture', 'firewall', 'segmentation', 'cloud', 'arquitectura', 'segmentación']),
      domain('Security Operations', 'Operaciones de seguridad', ['siem', 'log', 'incident', 'monitoring', 'playbook', 'incidente', 'monitoreo']),
      domain('Security Program Management and Oversight', 'Gestión y supervisión del programa de seguridad', ['policy', 'governance', 'risk', 'compliance', 'awareness', 'política', 'cumplimiento']),
    ],
  },
  {
    code: 'CySA+',
    name: 'CompTIA CySA+',
    nameEs: 'CompTIA CySA+',
    domains: [
      domain('Security Operations', 'Operaciones de seguridad', ['siem', 'log', 'monitoring', 'soc', 'monitoreo']),
      domain('Vulnerability Management', 'Gestión de vulnerabilidades', ['vulnerab', 'scan', 'cve', 'patch', 'parche']),
      domain('Incident Response and Management', 'Respuesta y gestión de incidentes', ['incident', 'forensic', 'containment', 'incidente', 'contención']),
      domain('Reporting and Communication', 'Informes y comunicación', ['report', 'stakeholder', 'metric', 'informe', 'comunicación']),
    ],
  },
  {
    code: 'Network+',
    name: 'CompTIA Network+',
    nameEs: 'CompTIA Network+',
    domains: [
      domain('Networking Concepts', 'Conceptos de redes', ['osi', 'tcp', 'ip', 'subnet', 'dns', 'protocolo']),
      domain('Network Implementation', 'Implementación de redes', ['switch', 'vlan', 'routing', 'wireless', 'enrut']),
      domain('Network Operations', 'Operaciones de red', ['monitoring', 'documentation', 'snmp', 'operación']),
      domain('Network Security', 'Seguridad de redes', ['firewall', 'acl', 'vpn', 'hardening', 'seguridad']),
      domain('Network Troubleshooting', 'Resolución de problemas de red', ['troubleshoot', 'latency', 'packet', 'diagnóstico']),
    ],
  },
  {
    code: 'CEH',
    name: 'CEH',
    nameEs: 'CEH',
    domains: [
      domain('Reconnaissance', 'Reconocimiento', ['recon', 'osint', 'footprint', 'reconocimiento']),
      domain('Scanning and Enumeration', 'Escaneo y enumeración', ['scan', 'nmap', 'enumeration', 'enumeración']),
      domain('Vulnerability Analysis', 'Análisis de vulnerabilidades', ['vulnerab', 'cve', 'exploit']),
      domain('System Hacking', 'Hacking de sistemas', ['privilege', 'password', 'hash', 'escalad']),
      domain('Malware Threats', 'Amenazas de malware', ['malware', 'trojan', 'ransomware']),
      domain('Sniffing and Social Engineering', 'Sniffing e ingeniería social', ['sniff', 'phishing', 'social']),
      domain('Web, Wireless, and Cryptography', 'Web, inalámbrico y criptografía', ['web', 'wireless', 'crypto', 'wifi', 'cifrado']),
    ],
  },
  {
    code: 'SC-200',
    name: 'Microsoft SC-200',
    nameEs: 'Microsoft SC-200',
    domains: [
      domain('Microsoft 365 Defender', 'Microsoft 365 Defender', ['365', 'defender for office', 'mdo']),
      domain('Defender for Endpoint', 'Defender para punto de conexión', ['endpoint', 'device', 'punto de conexión']),
      domain('Defender for Cloud', 'Defender for Cloud', ['defender for cloud', 'azure']),
      domain('Microsoft Sentinel', 'Microsoft Sentinel', ['sentinel', 'workbook', 'playbook']),
      domain('KQL Hunting', 'Búsqueda con KQL', ['kql', 'hunting', 'query', 'consulta']),
    ],
  },
  {
    code: 'SC-300',
    name: 'Microsoft SC-300',
    nameEs: 'Microsoft SC-300',
    domains: [
      domain('Identities in Microsoft Entra', 'Identidades en Microsoft Entra', ['entra', 'identity', 'user', 'identidad']),
      domain('Authentication and Access', 'Autenticación y acceso', ['mfa', 'conditional access', 'authentication', 'acceso condicional']),
      domain('Application Access', 'Acceso de aplicaciones', ['app', 'oauth', 'saml', 'aplicación']),
      domain('Identity Governance', 'Gobernanza de identidad', ['governance', 'access review', 'pim', 'gobernanza', 'revisión']),
    ],
  },
  {
    code: 'SC-100',
    name: 'Microsoft SC-100',
    nameEs: 'Microsoft SC-100',
    domains: [
      domain('Security Best Practices and Priorities', 'Prácticas y prioridades de seguridad', ['zero trust', 'priority', 'best practice', 'prioridad']),
      domain('Security Operations, Identity, and Compliance', 'Operaciones, identidad y cumplimiento', ['sentinel', 'compliance', 'identity', 'cumplimiento']),
      domain('Infrastructure Security', 'Seguridad de infraestructura', ['infrastructure', 'network', 'infraestructura']),
      domain('Applications and Data Security', 'Seguridad de aplicaciones y datos', ['application', 'data', 'encryption', 'aplicación', 'dato']),
    ],
  },
  {
    code: 'AZ-500',
    name: 'Microsoft AZ-500',
    nameEs: 'Microsoft AZ-500',
    domains: [
      domain('Identity and Access', 'Identidad y acceso', ['entra', 'rbac', 'pim', 'identity', 'identidad']),
      domain('Networking', 'Redes', ['nsg', 'firewall', 'vnet', 'red']),
      domain('Compute, Storage, and Databases', 'Cómputo, almacenamiento y bases de datos', ['storage', 'key vault', 'sql', 'almacenamiento']),
      domain('Defender for Cloud and Sentinel', 'Defender for Cloud y Sentinel', ['defender', 'sentinel', 'alert']),
    ],
  },
  {
    code: 'AWS-SEC',
    name: 'AWS Security Specialty',
    nameEs: 'AWS Security Specialty',
    domains: [
      domain('Threat Detection and Incident Response', 'Detección de amenazas y respuesta a incidentes', ['guardduty', 'incident', 'detective', 'incidente']),
      domain('Security Logging and Monitoring', 'Registro y monitoreo de seguridad', ['cloudtrail', 'cloudwatch', 'log', 'registro']),
      domain('Infrastructure Security', 'Seguridad de infraestructura', ['vpc', 'waf', 'shield', 'security group']),
      domain('Identity and Access Management', 'Gestión de identidad y acceso', ['iam', 'role', 'policy', 'identidad']),
      domain('Data Protection', 'Protección de datos', ['kms', 'encryption', 's3', 'cifrado']),
      domain('Management and Security Governance', 'Gestión y gobernanza de seguridad', ['organizations', 'config', 'governance', 'gobernanza']),
    ],
  },
  {
    code: 'GOOGLE',
    name: 'Google Cybersecurity',
    nameEs: 'Ciberseguridad de Google',
    domains: [
      domain('Foundations of Cybersecurity', 'Fundamentos de ciberseguridad', ['cia', 'confidentiality', 'fundamento']),
      domain('Security Risk Management', 'Gestión de riesgos de seguridad', ['risk', 'asset', 'riesgo']),
      domain('Networks and Network Security', 'Redes y seguridad de redes', ['network', 'firewall', 'protocol', 'red']),
      domain('Linux and SQL', 'Linux y SQL', ['linux', 'sql', 'bash', 'query']),
      domain('Assets, Threats, and Vulnerabilities', 'Activos, amenazas y vulnerabilidades', ['threat', 'vulnerab', 'asset', 'amenaza']),
      domain('Detection and Response', 'Detección y respuesta', ['siem', 'incident', 'log', 'incidente']),
      domain('Python Automation', 'Automatización con Python', ['python', 'automat', 'script']),
    ],
  },
]
const CODES = new Set(CERTIFICATIONS.map((item) => item.code))
export function certByCode(code: string | null | undefined): Certification | null {
  if (!code) return null
  return CERTIFICATIONS.find((item) => item.code === code) ?? null
}
export function normalizeCert(code: unknown): string {
  if (typeof code !== 'string') return ''
  const clean = code.trim()
  return CODES.has(clean) ? clean : ''
}
export function domainLabel(item: ExamDomain, locale: Locale): string {
  return locale === 'es' ? item.nameEs : item.name
}
export function officialDomains(code: string, locale: Locale): string[] {
  const cert = certByCode(code)
  if (!cert) return []
  return cert.domains.map((item) => domainLabel(item, locale))
}
export function mapTopicToDomain(code: string, blob: string, index: number, locale: Locale): string {
  const cert = certByCode(code)
  if (!cert) return ''
  const hay = blob.toLowerCase()
  let best = 0
  let bestScore = 0
  cert.domains.forEach((item, domainIndex) => {
    const label = domainLabel(item, locale).toLowerCase()
    let score = hay.includes(label) ? 5 : 0
    for (const word of item.keywords) {
      if (word && hay.includes(word)) score += 1
    }
    if (score > bestScore) {
      bestScore = score
      best = domainIndex
    }
  })
  const picked = bestScore > 0 ? cert.domains[best] : cert.domains[index % cert.domains.length]
  return domainLabel(picked, locale)
}
export function certPromptBlock(code: string, locale: Locale): string {
  const cert = certByCode(code)
  if (!cert) return 'Certification: none. Use a short topic tag taken from the source.'
  const name = locale === 'es' ? cert.nameEs : cert.name
  const domains = officialDomains(code, locale).map((item) => `- ${item}`).join('\n')
  return `Certification: ${name} (${cert.code})\nOfficial exam domains. Set every exam question topic to exactly one of these names, and align study-guide sections to them when the source supports it:\n${domains}`
}