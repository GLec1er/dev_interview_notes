/** Логотипы компаний, лежащие в сборке: с того же origin, поэтому их можно читать через canvas. */
const bundledLogos = import.meta.glob<string>('../../assets/company-logos/*.png', {
  eager: true,
  import: 'default',
  query: '?url&no-inline',
});

export const bundledLogoUrl = (slug: string): string | undefined => bundledLogos[`../../assets/company-logos/${slug}.png`];
