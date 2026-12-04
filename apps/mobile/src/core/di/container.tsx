import { createContext, useContext, type ReactNode } from "react";

/** A typed key for one dependency. Features declare their own tokens; the composition root binds them. */
export interface Token<T> {
  readonly key: symbol;
  readonly description: string;
  readonly type?: T;
}

export function createToken<T>(description: string): Token<T> {
  return { key: Symbol(description), description };
}

export class Container {
  private readonly values = new Map<symbol, unknown>();

  bind<T>(token: Token<T>, value: T): this {
    this.values.set(token.key, value);
    return this;
  }

  resolve<T>(token: Token<T>): T {
    if (!this.values.has(token.key)) {
      throw new Error(`No dependency bound for ${token.description}`);
    }
    return this.values.get(token.key) as T;
  }
}

const ContainerContext = createContext<Container | null>(null);

interface ContainerProviderProps {
  readonly container: Container;
  readonly children: ReactNode;
}

export function ContainerProvider({ container, children }: ContainerProviderProps) {
  return <ContainerContext.Provider value={container}>{children}</ContainerContext.Provider>;
}

export function useDependency<T>(token: Token<T>): T {
  const container = useContext(ContainerContext);
  if (container === null) {
    throw new Error("useDependency must be used inside ContainerProvider");
  }
  return container.resolve(token);
}
