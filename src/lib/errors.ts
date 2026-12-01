/** 把捕获到的错误变成可以给用户看的一句话 */
export const messageOf = (error: unknown) => (error instanceof Error ? error.message : '出了点问题，请稍后再试')
