type WhatsAppMarkProps = {
  size?: number;
  label?: string;
};

export default function WhatsAppMark({ size = 18, label = 'WhatsApp' }: WhatsAppMarkProps) {
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '7px' }}>
      <span
        aria-hidden="true"
        style={{
          width: size,
          height: size,
          display: 'inline-grid',
          placeItems: 'center',
          borderRadius: '50%',
          color: '#ffffff',
          background: 'linear-gradient(135deg, #25D366, #128C7E)',
          boxShadow: '0 0 16px rgba(37, 211, 102, 0.35)',
          flex: '0 0 auto',
        }}
      >
        <svg width={Math.max(12, size - 5)} height={Math.max(12, size - 5)} viewBox="0 0 32 32" fill="currentColor">
          <path d="M16.04 3.2A12.73 12.73 0 0 0 5.15 22.5L3.2 28.8l6.48-1.9A12.72 12.72 0 1 0 16.04 3.2Zm0 2.36a10.36 10.36 0 1 1-5.29 19.27l-.38-.22-3.72 1.1 1.12-3.6-.25-.39A10.36 10.36 0 0 1 16.04 5.56Zm-4.1 5.5c-.25-.6-.52-.62-.76-.63h-.65c-.23 0-.6.08-.92.4-.32.35-1.2 1.18-1.2 2.86 0 1.68 1.23 3.3 1.4 3.53.17.23 2.38 3.82 5.88 5.2 2.9 1.14 3.5.91 4.13.85.63-.06 2.04-.83 2.33-1.64.29-.8.29-1.5.2-1.64-.08-.14-.31-.23-.66-.4-.35-.17-2.04-1-2.36-1.12-.31-.12-.54-.17-.77.17-.23.34-.89 1.12-1.09 1.34-.2.23-.4.26-.74.09-.35-.17-1.46-.54-2.78-1.72-1.03-.91-1.72-2.04-1.92-2.38-.2-.35-.02-.54.15-.71.15-.15.35-.4.52-.6.17-.2.23-.34.35-.57.11-.23.06-.43-.03-.6-.08-.17-.74-1.85-1.08-2.53Z" />
        </svg>
      </span>
      {label && <span>{label}</span>}
    </span>
  );
}
