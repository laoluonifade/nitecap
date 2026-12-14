/** Loads Paystack's v2 inline script once and resolves with the PaystackPop class. */
export interface PaystackCallbacks {
  onSuccess?: (tx: { reference?: string }) => void;
  onCancel?: () => void;
  onError?: (error: { message?: string }) => void;
}
export interface PaystackPopInstance { resumeTransaction(accessCode: string, callbacks?: PaystackCallbacks): void }
type PaystackPopClass = new () => PaystackPopInstance;
declare global { interface Window { PaystackPop?: PaystackPopClass } }

const SRC = 'https://js.paystack.co/v2/inline.js';
let loading: Promise<PaystackPopClass> | null = null;

export function loadPaystack(): Promise<PaystackPopClass> {
  if (window.PaystackPop) return Promise.resolve(window.PaystackPop);
  if (loading) return loading;
  loading = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = SRC;
    script.async = true;
    script.onload = () => (window.PaystackPop ? resolve(window.PaystackPop) : reject(new Error('Paystack unavailable')));
    script.onerror = () => { loading = null; script.remove(); reject(new Error('Paystack unavailable')); };
    document.head.append(script);
  });
  return loading;
}
