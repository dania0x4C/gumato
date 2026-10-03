import type { Config } from 'tailwindcss';

// 규마토 디자인 규격입니다. Tailwind 기본 팔레트(green/gray/red)를 그대로 쓰면 흔한 "기본
// 템플릿" 느낌이 나서, 색·모서리·글꼴을 서비스 고유 값으로 덮어씁니다. 화면에서는 가급적
// 이 토큰과 globals.css의 공통 클래스(btn, field, card 등)만 씁니다.
const config: Config = {
  content: ['./src/**/*.{js,ts,jsx,tsx,mdx}'],
  theme: {
    extend: {
      colors: {
        // 채도를 조금 낮춘 깊은 채소 초록입니다(기본 green-600 #16a34a 대신).
        brand: {
          50: '#EFF7F1',
          100: '#DCEFE2',
          200: '#B7DDC4',
          300: '#86C49E',
          400: '#52A574',
          500: '#2F8A57',
          600: '#1E7548',
          700: '#17603B',
          800: '#124B2E',
          900: '#0C3520',
        },
        // 할인율·단가 같은 "가격 혜택" 강조에만 쓰는 보조색입니다.
        accent: {
          50: '#FFF5E8',
          100: '#FFE7C7',
          500: '#F0962E',
          600: '#D97E17',
        },
        // 회색은 차가운 기본 gray 대신 살짝 따뜻한 중성색으로 바꿉니다. 기존 화면의
        // text-gray-*/bg-gray-*/border-gray-*가 모두 이 값을 따릅니다.
        gray: {
          50: '#F7F7F5',
          100: '#F1F1EE',
          200: '#E6E5E1',
          300: '#D5D3CE',
          400: '#A8A6A0',
          500: '#7C7A75',
          600: '#5E5C58',
          700: '#42413E',
          800: '#2B2A28',
          900: '#191918',
        },
        red: {
          50: '#FDF0F0',
          100: '#FBDCDC',
          200: '#F6BDBD',
          300: '#EE9A9B',
          400: '#E8686B',
          500: '#DC3E42',
          600: '#C42F33',
          700: '#A12528',
        },
        amber: {
          50: '#FFF7EB',
          100: '#FFEBCC',
          500: '#E58A12',
          600: '#C9740A',
          700: '#A65E08',
        },
      },
      fontFamily: {
        sans: [
          'Pretendard Variable',
          'Pretendard',
          '-apple-system',
          'BlinkMacSystemFont',
          'Apple SD Gothic Neo',
          'Malgun Gothic',
          'sans-serif',
        ],
      },
      // 모서리는 4단계만 씁니다: 입력·버튼 12px, 카드·사진 16px, 큰 박스·시트 24px, 알약.
      // 기존 화면의 `rounded`(기본 4px)도 12px로 올려 한 번에 맞춥니다.
      borderRadius: {
        DEFAULT: '12px',
        md: '10px',
        lg: '14px',
        xl: '16px',
        '2xl': '20px',
        '3xl': '24px',
      },
      letterSpacing: {
        tight: '-0.02em',
        tighter: '-0.03em',
      },
      maxWidth: {
        // 쇼핑 화면 기둥 폭입니다. PC에서도 이 폭 하나로 보여줘 앱처럼 일관된 화면을 만듭니다.
        shop: '640px',
      },
      boxShadow: {
        sheet: '0 -8px 32px rgba(25, 25, 24, 0.12)',
        float: '0 6px 20px rgba(25, 25, 24, 0.14)',
      },
    },
  },
};

export default config;
