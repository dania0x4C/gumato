// 입력칸 바로 아래에 붙는 검증 안내 문구입니다. 폼 맨 아래에 모아 보여주면 어느 칸을
// 고쳐야 하는지 찾기 어려워서, 해당 칸 옆에 띄웁니다.
export function FieldErrorText({ message }: { message?: string | null }): JSX.Element | null {
  if (!message) {
    return null;
  }
  return (
    <p role="alert" className="text-xs text-red-500">
      {message}
    </p>
  );
}
