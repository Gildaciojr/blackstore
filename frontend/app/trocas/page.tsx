import Link from "next/link";
import { Banknote, Ban, ClipboardList, PackageX, RotateCcw, Shirt, ShieldAlert, Repeat, Headset } from "lucide-react";
import LegalPage, { textLink, type LegalSection } from "@/components/legal/LegalPage";
import { mailtoLink } from "@/lib/contact";
import { pageMetadata } from "@/lib/seo";
import { whatsappLink } from "@/lib/whatsapp";

export const metadata = pageMetadata(
  "Trocas e Devoluções",
  "Como desistir da compra em até 7 dias, resolver defeitos ou itens errados e pedir troca de tamanho ou modelo na Blackstore.",
);

const REQUEST = [
  "Olá! Quero abrir uma solicitação de troca ou devolução.",
  "Número do pedido:",
  "Produto e tamanho:",
  "O que desejo (desistência, defeito, item errado ou troca):",
  "Nome e e-mail usados na compra:",
].join("\n");

const sections: LegalSection[] = [
  {
    id: "arrependimento",
    title: "Desistência da compra (direito de arrependimento)",
    icon: RotateCcw,
    content: (
      <>
        <p>
          Em compras feitas pela internet, você pode desistir em até <strong>7 dias corridos a partir
          do recebimento do produto</strong>, sem precisar justificar (art. 49 do Código de Defesa do
          Consumidor e Decreto 7.962/2013).
        </p>
        <ul>
          <li>Os valores pagos, incluindo o frete, são devolvidos integralmente e atualizados.</li>
          <li>Não há multa nem cobrança de frete para a devolução: combinamos o envio com você.</li>
          <li>Vale também para produtos em promoção, com cupom ou comprados no atacado, quando a compra for de consumo.</li>
          <li>Basta nos avisar dentro do prazo. Confirmamos o recebimento do seu pedido de desistência.</li>
        </ul>
      </>
    ),
  },
  {
    id: "defeitos",
    title: "Produtos com defeito",
    icon: ShieldAlert,
    content: (
      <>
        <p>
          Para defeitos aparentes em roupas, o prazo legal para reclamar é de <strong>90 dias a partir
          do recebimento</strong>. Se o defeito for oculto, o prazo começa quando ele aparecer.
        </p>
        <p>
          Temos até 30 dias para resolver o defeito. Se não for resolvido, você escolhe entre a
          substituição do produto, a devolução do valor pago ou um abatimento no preço, como prevê o
          art. 18 do Código de Defesa do Consumidor. Você não é obrigado a aceitar crédito na loja.
        </p>
        <p>
          Há exceções legais em que você pode exigir essas soluções imediatamente, sem esperar os 30
          dias: quando a troca das partes com defeito puder comprometer a qualidade ou as
          características do produto ou diminuir seu valor, ou quando se tratar de produto essencial
          (art. 18, § 3º).
        </p>
        <p>
          Os custos necessários de devolução por defeito são assumidos pela BLACKSTORE. Nenhum produto
          é substituído sem a sua concordância.
        </p>
      </>
    ),
  },
  {
    id: "item-errado",
    title: "Produto diferente do pedido",
    icon: PackageX,
    content: (
      <p>
        Se você recebeu produto, tamanho, cor ou quantidade diferente do que comprou, fale com a
        gente. Os custos necessários de devolução por envio incorreto são assumidos pela BLACKSTORE.
        Corrigimos o envio ou, se você preferir, cancelamos o item e devolvemos o valor pago,
        respeitados os demais direitos previstos em lei. Nenhum produto é substituído sem a sua
        concordância.
      </p>
    ),
  },
  {
    id: "troca-por-preferencia",
    title: "Troca de tamanho ou modelo por preferência",
    icon: Repeat,
    content: (
      <p>
        Dentro dos 7 dias do recebimento, você pode exercer a desistência descrita acima. Fora das
        situações previstas em lei, a troca por preferência é uma cortesia: cada pedido é avaliado
        individualmente pelo atendimento, que informa antes se é possível e em quais condições.
      </p>
    ),
  },
  {
    id: "cancelamento",
    title: "Cancelamento do pedido",
    icon: Ban,
    content: (
      <p>
        Peça o cancelamento pelo WhatsApp ou e-mail, informando o número do pedido. Nada é cancelado
        nem estornado automaticamente: nossa equipe confirma o cancelamento e trata o estorno
        manualmente. Se o produto já estiver a caminho ou tiver sido entregue, combinamos a devolução,
        e vale o direito de arrependimento descrito acima.
      </p>
    ),
  },
  {
    id: "como-solicitar",
    title: "Como solicitar",
    icon: ClipboardList,
    content: (
      <>
        <ol>
          <li>Envie o número do pedido (em <Link href="/account/orders" prefetch={false} className={textLink}>Meus pedidos</Link>), o produto e o que deseja.</li>
          <li>Informe o nome e o e-mail usados na compra. Em caso de defeito ou item errado, fotos ajudam na análise.</li>
          <li>Aguarde as instruções de envio antes de postar o produto.</li>
        </ol>
        <div className="flex flex-col sm:flex-row gap-3">
          <a href={whatsappLink(REQUEST)} target="_blank" rel="noopener noreferrer" className="bs-btn bs-btn-primary">
            Solicitar pelo WhatsApp
          </a>
          <a href={mailtoLink("Troca ou devolução", REQUEST)} className="bs-btn bs-btn-secondary">
            Solicitar por e-mail
          </a>
        </div>
      </>
    ),
  },
  {
    id: "conservacao",
    title: "Cuidados com as peças",
    icon: Shirt,
    content: (
      <p>
        Você pode experimentar as peças como faria em uma loja. Para agilizar a devolução, evite usar
        além disso ou lavar e, se ainda tiver, envie a embalagem, as etiquetas e os acessórios. A
        falta da embalagem original, por si só, não impede o exercício dos seus direitos.
      </p>
    ),
  },
  {
    id: "reembolso",
    title: "Devolução dos valores",
    icon: Banknote,
    content: (
      <>
        <p>
          Os estornos são feitos manualmente pela nossa equipe. Na desistência, comunicamos
          imediatamente a instituição de pagamento. Em compras no cartão, o crédito aparece conforme o
          fechamento da fatura da sua operadora. Em compras por PIX, o valor é devolvido ao pagador, e
          podemos confirmar os dados com você.
        </p>
      </>
    ),
  },
  {
    id: "acompanhamento",
    title: "Atendimento e acompanhamento",
    icon: Headset,
    content: (
      <p>
        Acompanhe sua solicitação pelo mesmo canal em que a abriu. Respondemos em até 5 dias. Nada
        nesta página limita os direitos garantidos pela legislação, e você também pode procurar o
        Procon ou a plataforma consumidor.gov.br.
      </p>
    ),
  },
];

export default function ReturnsPage() {
  return (
    <LegalPage
      path="/trocas"
      eyebrow="Seus direitos"
      title="Trocas e Devoluções"
      intro={
        <p>
          São três situações diferentes: desistência da compra, defeito (ou item errado) e troca por
          preferência. Veja qual é a sua.
        </p>
      }
      sections={sections}
      subject="Troca ou devolução"
    />
  );
}
