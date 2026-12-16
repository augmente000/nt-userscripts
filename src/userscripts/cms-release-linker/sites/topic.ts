export function findTopic(selector: string): { title: HTMLAnchorElement; id: string } | undefined {
    const title = document.querySelector<HTMLAnchorElement>(`${selector}[href]`);
    if (!title) {
        return undefined;
    }

    const id = new URL(title.href).searchParams.get('t');
    if (id && /^[1-9]\d*$/.test(id)) {
        return { title, id };
    }
    return undefined;
}
