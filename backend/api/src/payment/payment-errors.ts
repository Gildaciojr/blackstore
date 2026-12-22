import { BadRequestException, HttpException, ServiceUnavailableException } from '@nestjs/common';
import { isPagbankResultUnknown } from './providers/pagbank.provider';

export const UNKNOWN_RESULT_MESSAGE =
  'Não conseguimos confirmar o resultado do pagamento. Não pague novamente: acompanhe o status nesta página.';
export const REFUSED_MESSAGE =
  'O pagamento não foi aceito. Seu pedido continua reservado: tente outro cartão ou pague com PIX.';

/** Troca falhas técnicas por mensagens com o próximo passo. Erros já tratados passam intactos. */
export function toCustomerPaymentError(error: unknown): unknown {
  if (isPagbankResultUnknown(error)) return new ServiceUnavailableException(UNKNOWN_RESULT_MESSAGE);
  if (error instanceof HttpException) return error;
  if (typeof error === 'object' && error !== null && 'isAxiosError' in error) {
    return new BadRequestException(REFUSED_MESSAGE);
  }
  return error;
}
