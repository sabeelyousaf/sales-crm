import { createSlice, PayloadAction } from '@reduxjs/toolkit'

export interface AuthUser {
  id: number
  email: string
  role: 'ADMIN' | 'SALES_MANAGER' | 'SALES_REP'
  displayName?: string | null
  avatarUrl?: string | null
}

interface AuthState {
  token: string | null
  user: AuthUser | null
}

const initialState: AuthState = {
  token: null,
  user: null,
}

const authSlice = createSlice({
  name: 'auth',
  initialState,
  reducers: {
    setCredentials(
      state,
      action: PayloadAction<{ token: string; user: AuthUser }>,
    ) {
      state.token = action.payload.token
      state.user = action.payload.user
    },
    clearCredentials(state) {
      state.token = null
      state.user = null
    },
  },
})

export const { setCredentials, clearCredentials } = authSlice.actions
export default authSlice.reducer

