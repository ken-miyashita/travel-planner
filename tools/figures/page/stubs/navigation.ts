// next/navigation の代わり。画面を移らない
export const useRouter = () => ({ push() {}, replace() {}, refresh() {}, back() {} });
export const usePathname = () => "/";
export const useSearchParams = () => new URLSearchParams();
export function redirect(): never {
  throw new Error("図の画面では、redirect は使えない");
}
export function notFound(): never {
  throw new Error("図の画面では、notFound は使えない");
}
