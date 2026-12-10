
import React, {
  createContext,
  useContext,
  useEffect,
  useState,
  useCallback,
  useRef,
} from 'react';

import type { Product } from '../types';
import { api } from '../api';

interface ApiProductImage {
  id: number;
  url: string;
  alt: string;
  sort_order: number;
}

interface ApiProduct extends Omit<Product, 'images'> {
  images: ApiProductImage[];
}

interface ProductContextType {
  products: Product[];
  loading: boolean;
  refresh: () => Promise<void>;
}

const ProductContext =
  createContext<ProductContextType | undefined>(undefined);

export const ProductProvider: React.FC<{
  children: React.ReactNode;
}> = ({ children }) => {
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);

  const hasProductsRef = useRef(false);
  const failedRef = useRef(false);
  const inFlightRef = useRef<Promise<void> | null>(null);

  hasProductsRef.current = products.length > 0;

  const refresh = useCallback(async () => {
    // Prevent duplicate requests while one is already running.
    if (inFlightRef.current) {
      return inFlightRef.current;
    }

    const request = (async () => {
      // Don't hide products already displayed during a refresh.
      if (!hasProductsRef.current) {
        setLoading(true);
      }

      try {
        let lastError: unknown;

        // Try up to 3 times if the backend is waking up.
        for (let attempt = 0; attempt < 3; attempt++) {
          try {
            const data = await api<ApiProduct[]>('/products/');

            if (!Array.isArray(data)) {
              throw new Error('Invalid products response from server');
            }

            const formattedProducts: Product[] = data.map(
              (product) => ({
                ...product,
                images: [...(product.images || [])]
                  .sort(
                    (a, b) => a.sort_order - b.sort_order
                  )
                  .map((image) => image.url),
              })
            );

            setProducts(formattedProducts);
            failedRef.current = false;

            console.log(
              'NARVEKA products loaded:',
              formattedProducts
            );

            return;
          } catch (error) {
            lastError = error;

            console.warn(
              `Product request attempt ${attempt + 1} failed:`,
              error
            );

            if (attempt < 2) {
              await new Promise((resolve) =>
                setTimeout(resolve, 2000 * (attempt + 1))
              );
            }
          }
        }

        failedRef.current = true;

        console.error(
          'Could not load products after 3 attempts:',
          lastError
        );

        // Important: Do NOT clear existing products here.
      } finally {
        setLoading(false);
        inFlightRef.current = null;
      }
    })();

    inFlightRef.current = request;
    return request;
  }, []);

  useEffect(() => {
    void refresh();

    // If the first load failed, try again when the visitor
    // returns to the store tab.
    const handleVisibilityChange = () => {
      if (
        document.visibilityState === 'visible' &&
        failedRef.current
      ) {
        void refresh();
      }
    };

    document.addEventListener(
      'visibilitychange',
      handleVisibilityChange
    );

    return () => {
      document.removeEventListener(
        'visibilitychange',
        handleVisibilityChange
      );
    };
  }, [refresh]);

  return (
    <ProductContext.Provider
      value={{ products, loading, refresh }}
    >
      {children}
    </ProductContext.Provider>
  );
};

export const useProducts = () => {
  const context = useContext(ProductContext);

  if (!context) {
    throw new Error(
      'useProducts must be used inside ProductProvider'
    );
  }

  return context;
};
