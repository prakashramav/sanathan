import React from 'react';
import { render, screen } from '@testing-library/react';
import OmLoader from '@/components/common/OmLoader';

describe('Sacred OmLoader Component', () => {
  test('renders glowing animated Om medallion and loading details message', () => {
    const { container } = render(<OmLoader size="lg" message="Loading authentic scripture details..." />);

    const status = screen.getByRole('status');
    expect(status).toHaveTextContent('Loading authentic scripture details...');
    expect(status).toHaveTextContent('ॐ');
    expect(container.querySelector('.om-loader-aura')).toBeInTheDocument();
    expect(container.querySelector('.om-loader-ring')).toBeInTheDocument();
    expect(container.querySelector('.om-loader-ring-inner')).toBeInTheDocument();
    expect(container.querySelector('.om-loader-symbol')).toBeInTheDocument();
  });

  test('renders compact inline Om spinner for live translation cards', () => {
    const { container } = render(
      <OmLoader size="inline" message="Generating clear meaning in Telugu..." />
    );

    const status = screen.getByRole('status');
    expect(status).toHaveTextContent('Generating clear meaning in Telugu...');
    expect(status).toHaveTextContent('ॐ');
    expect(container.querySelector('.om-loader-ring')).toBeInTheDocument();
  });
});
