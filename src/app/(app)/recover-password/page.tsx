import { permanentRedirect } from 'next/navigation'

export default function RecoverPasswordRedirectPage() {
  permanentRedirect('/forgot-password')
}
