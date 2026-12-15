export function paymentLinkNotice(status: string | null | undefined) {
  switch (status) {
    case 'connected': return 'Mercado Pago vinculado. Actualizando tu cuenta…';
    case 'cancelled': return 'Vinculación cancelada. Tu cuenta de Oficia sigue disponible.';
    case 'expired': case 'invalid_grant': return 'El enlace de vinculación venció. Solicita uno nuevo.';
    case 'invalid_client': case 'invalid_scope': case 'unauthorized_client': case 'invalid_request': case 'forbidden':
      return 'La vinculación necesita un ajuste de Oficia. Tu cuenta está segura; no se realizó ningún cobro.';
    case 'marketplace_account': return 'Esta cuenta de Mercado Pago pertenece a la plataforma Oficia. Para Split debes vincular otra cuenta de vendedor; el perfil administrador de Oficia sí puede ser anfitrión.';
    case 'account_environment': return 'Esta cuenta de Mercado Pago es de producción y Oficia sigue en pruebas, o viceversa. Usa una cuenta del ambiente correspondiente; no se realizó ningún cobro.';
    case 'save_failed': return 'No se guardó la vinculación. Vuelve a intentarlo desde tu perfil.';
    case 'invalid_response': case 'provider_unavailable': return 'Mercado Pago no completó la vinculación. Inténtalo más tarde.';
    default: return '';
  }
}

export function shouldShowLaunchIntro(search: string, hash: string) {
  const params = new URLSearchParams(search);
  const fragment = new URLSearchParams(hash.replace(/^#/, ''));
  return !['mp_link', 'mp_return', 'code', 'error', 'oficia_screen'].some(key => params.has(key)) && !fragment.has('access_token') && !fragment.has('error');
}
