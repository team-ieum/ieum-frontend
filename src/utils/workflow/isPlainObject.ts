/** 배열·`null`이 아닌 객체인지. 서버·저장소에서 온 `unknown` 값을 키로 읽기 전에 좁힌다. */
export const isPlainObject = (value: unknown): value is Record<string, unknown> =>
	typeof value === 'object' && value !== null && !Array.isArray(value)
