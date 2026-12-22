/**
 * Entrada suave feita só em CSS. O conteúdo nasce visível no HTML do servidor,
 * sem esperar o JavaScript, o que importa para o maior conteúdo da tela.
 */
export default function Reveal({
  children,
}: {
  children: React.ReactNode;
  delay?: number;
}) {
  return <div className="bs-reveal">{children}</div>;
}
