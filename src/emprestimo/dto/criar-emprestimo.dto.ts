import { IsInt, IsNotEmpty, IsString } from "class-validator";

export class CriarEmprestimoDto {
    @IsInt()
    livro_id: number;

    @IsString()
    @IsNotEmpty()
    leitor: string;
}