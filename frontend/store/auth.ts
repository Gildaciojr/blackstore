"use client";

import { create } from "zustand";
import { apiFetch } from "@/lib/api";
import {
  CHECKOUT_PENDING_KEY,
  clearPurchasePreferences,
  parkAccountItems,
  clearStoredSession,
  readToken,
} from "@/lib/session";

type User = {
  id: string;
};

type AuthState = {
  user: User | null;
  token: string | null;
  /** Falso até a sessão guardada ser lida no navegador. */
  ready: boolean;

  /** Falso para credenciais erradas; lança erro em falha de conexão. */
  login: (email: string, password: string) => Promise<boolean>;
  logout: () => void;

  loadSession: () => void;
};

export const useAuth = create<AuthState>((set) => ({
  user: null,
  token: null,
  ready: false,

  login: async (email, password) => {
    try {
      const res = await apiFetch<{ token: string }>("/auth/login", {
        method: "POST",
        body: JSON.stringify({ email: email.trim(), password }),
      });

      const payload = readToken(res.token);
      if (!payload) return false;

      // Outra conta neste navegador não herda cupom nem CEP da anterior.
      const previous = localStorage.getItem("bs_customer");
      if (previous && previous !== payload.userId) {
        clearPurchasePreferences();
        localStorage.removeItem(CHECKOUT_PENDING_KEY);
        parkAccountItems(payload.userId);
      }

      localStorage.setItem("bs_token", res.token);
      localStorage.setItem("bs_customer", payload.userId);

      // Cookie lido pelo middleware para proteger as páginas da conta.
      const secure = window.location.protocol === "https:" ? "; secure" : "";
      document.cookie = `bs_token=${res.token}; path=/; max-age=604800; samesite=lax${secure}`;

      set({ token: res.token, user: { id: payload.userId }, ready: true });

      return true;
    } catch (error) {
      // Credencial errada devolve falso; falha de rede ou do servidor é informada.
      // Senha curta demais é recusada pela API antes de conferir: é credencial errada.
      if (error instanceof Error && /Invalid credentials|password must/.test(error.message)) {
        return false;
      }
      throw error;
    }
  },

  logout: () => {
    clearStoredSession();
    set({ token: null, user: null });
  },

  loadSession: () => {
    const token = localStorage.getItem("bs_token");
    const payload = token ? readToken(token) : null;

    if (!token || !payload) {
      // Token ausente, adulterado ou vencido nunca derruba a loja.
      if (token) clearStoredSession();
      set({ token: null, user: null, ready: true });
      return;
    }

    localStorage.setItem("bs_customer", payload.userId);
    set({ token, user: { id: payload.userId }, ready: true });
  },
}));
