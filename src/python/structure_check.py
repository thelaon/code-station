"""Trusted parser. Input programs are parsed as data and never executed."""
import ast
import json


def layout(source):
    if not isinstance(source, str) or len(source.encode('utf-8')) > 65536:
        raise ValueError('source_limit')
    tree = ast.parse(source)
    if sum(1 for _ in ast.walk(tree)) > 4096:
        raise ValueError('node_limit')

    def visit(node, path, depth=0):
        if depth > 80:
            raise ValueError('depth_limit')
        result = []
        for field, value in ast.iter_fields(node):
            if isinstance(value, list):
                for i, child in enumerate(value):
                    if isinstance(child, ast.AST):
                        result.extend(visit(child, path + '/' + field + ':' + str(i), depth + 1))
            elif isinstance(value, ast.AST):
                result.extend(visit(value, path + '/' + field, depth + 1))
        if isinstance(node, ast.stmt):
            # Only statement location/topology matters; expression shape does not.
            return [(path, node.lineno)] + result
        return result

    # Paths to statements include only statement containers, not expression nodes.
    # Descendant statements cannot occur inside expressions in Python's AST.
    return visit(tree, '')


def check(data):
    try:
        reference = layout(data['reference'])
    except (SyntaxError, ValueError, RecursionError) as e:
        return {'version': 1, 'kind': 'reference_invalid', 'message': '参考程序无法完成AST结构检查：' + type(e).__name__}
    try:
        student = layout(data['student'])
    except SyntaxError:
        return {'version': 1, 'kind': 'syntax_error', 'message': '学生程序语法错误，无法比较AST布局'}
    except (ValueError, RecursionError):
        return {'version': 1, 'kind': 'limit', 'message': 'AST结构检查超出节点或深度限制，未计分'}
    good = reference == student
    return {'version': 1, 'kind': 'pass' if good else 'rule_fail', 'message': 'AST语句布局符合' if good else 'AST语句布局不符：不得增删、移动或改变语句的嵌套位置'}


if __name__ == '__main__':
    with open('structure.json', encoding='utf-8') as f:
        print(json.dumps(check(json.load(f)), ensure_ascii=False))
