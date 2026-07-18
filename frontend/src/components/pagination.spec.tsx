import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Pagination } from './pagination';

describe('Pagination', () => {
  it('totalPages가 1 이하면 아무것도 렌더링하지 않는다', () => {
    const { container } = render(<Pagination page={1} totalPages={1} onChange={jest.fn()} />);

    expect(container).toBeEmptyDOMElement();
  });

  it('totalPages만큼 페이지 번호 버튼을 렌더링한다', () => {
    render(<Pagination page={2} totalPages={3} onChange={jest.fn()} />);

    expect(screen.getByRole('button', { name: '1' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '2' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '3' })).toBeInTheDocument();
  });

  it('페이지 번호를 클릭하면 onChange가 해당 번호로 호출된다', async () => {
    const onChange = jest.fn();
    const user = userEvent.setup();
    render(<Pagination page={1} totalPages={3} onChange={onChange} />);

    await user.click(screen.getByRole('button', { name: '3' }));

    expect(onChange).toHaveBeenCalledWith(3);
  });

  it('totalLabel이 주어지면 함께 표시한다', () => {
    render(<Pagination page={1} totalPages={2} onChange={jest.fn()} totalLabel="전체 42개" />);

    expect(screen.getByText('전체 42개')).toBeInTheDocument();
  });
});
