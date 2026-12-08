-- =====================================================================
-- SGA-BAL - Módulo de Estoque Local (copa e papelaria)
-- Script de criação do banco de dados - MySQL 8.0.16 ou superior
-- 14 tabelas, conforme a ERS (seção 3.2)
-- =====================================================================

DROP DATABASE IF EXISTS sga_bal;
CREATE DATABASE sga_bal
  DEFAULT CHARACTER SET utf8mb4
  DEFAULT COLLATE utf8mb4_unicode_ci;
USE sga_bal;

-- ---------------------------------------------------------------------
-- 1. biblioteca: espelha o cadastro de unidades do sistema da Prefeitura (RF_B3)
-- ---------------------------------------------------------------------
CREATE TABLE biblioteca (
  id_biblioteca INT UNSIGNED NOT NULL AUTO_INCREMENT,
  nome          VARCHAR(150) NOT NULL,
  endereco      VARCHAR(255) NULL,
  situacao      ENUM('ATIVA','INATIVA') NOT NULL DEFAULT 'ATIVA',
  PRIMARY KEY (id_biblioteca),
  UNIQUE KEY uk_biblioteca_nome (nome)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 2. usuario: Gestor Local, Funcionário e responsável do Estoque Central
--    id_biblioteca obrigatório para GESTOR_LOCAL e FUNCIONARIO
--    e nulo para ESTOQUE_CENTRAL (RN01)
-- ---------------------------------------------------------------------
CREATE TABLE usuario (
  id_usuario        INT UNSIGNED NOT NULL AUTO_INCREMENT,
  id_biblioteca     INT UNSIGNED NULL,
  nome              VARCHAR(150) NOT NULL,
  login             VARCHAR(60)  NOT NULL,
  cpf               CHAR(11)     NULL COMMENT 'Somente dígitos; exibido com máscara 000.000.000-00',
  matricula         VARCHAR(8)   NULL COMMENT 'Matrícula funcional na Prefeitura (somente dígitos)',
  telefone          VARCHAR(11)  NULL COMMENT 'Somente dígitos; exibido com máscara (00) 00000-0000',
  senha_hash        VARCHAR(255) NOT NULL COMMENT 'Hash Argon2id ou bcrypt com salt; nunca a senha original',
  perfil            ENUM('GESTOR_LOCAL','FUNCIONARIO','ESTOQUE_CENTRAL') NOT NULL,
  situacao          ENUM('ATIVO','BLOQUEADO','INATIVO') NOT NULL DEFAULT 'ATIVO',
  tentativas_falhas TINYINT UNSIGNED NOT NULL DEFAULT 0,
  bloqueado_ate     DATETIME NULL,
  troca_senha       BOOLEAN NOT NULL DEFAULT TRUE COMMENT 'Exige troca da senha no primeiro acesso',
  criado_por        INT UNSIGNED NULL,
  criado_em         DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id_usuario),
  UNIQUE KEY uk_usuario_login (login),
  UNIQUE KEY uk_usuario_cpf (cpf),
  CONSTRAINT ck_usuario_cpf CHECK (cpf IS NULL OR cpf REGEXP '^[0-9]{11}$'),
  CONSTRAINT ck_usuario_telefone CHECK (telefone IS NULL OR telefone REGEXP '^[0-9]{10,11}$'),
  KEY idx_usuario_biblioteca (id_biblioteca),
  CONSTRAINT fk_usuario_biblioteca FOREIGN KEY (id_biblioteca)
    REFERENCES biblioteca (id_biblioteca),
  CONSTRAINT fk_usuario_criado_por FOREIGN KEY (criado_por)
    REFERENCES usuario (id_usuario),
  CONSTRAINT ck_usuario_vinculo CHECK (
    (perfil IN ('GESTOR_LOCAL','FUNCIONARIO') AND id_biblioteca IS NOT NULL)
    OR (perfil = 'ESTOQUE_CENTRAL' AND id_biblioteca IS NULL)
  )
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 3. permissao_usuario: permissões concedidas pelo Gestor Local (RN03)
-- ---------------------------------------------------------------------
CREATE TABLE permissao_usuario (
  id_usuario       INT UNSIGNED NOT NULL,
  codigo_permissao ENUM('VER_LINHA_DO_TEMPO','DAR_BAIXA','REGISTRAR_SAIDA','CONSULTAR_ESTOQUE') NOT NULL,
  concedida_por    INT UNSIGNED NOT NULL,
  data_hora        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id_usuario, codigo_permissao),
  CONSTRAINT fk_permissao_usuario FOREIGN KEY (id_usuario)
    REFERENCES usuario (id_usuario),
  CONSTRAINT fk_permissao_concedida_por FOREIGN KEY (concedida_por)
    REFERENCES usuario (id_usuario)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 4. parametro: parâmetros configuráveis (ex.: prazo de resposta - RN17)
-- ---------------------------------------------------------------------
CREATE TABLE parametro (
  id_parametro  INT UNSIGNED NOT NULL AUTO_INCREMENT,
  chave         VARCHAR(60)  NOT NULL,
  valor         VARCHAR(100) NOT NULL,
  descricao     VARCHAR(255) NULL,
  atualizado_em DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id_parametro),
  UNIQUE KEY uk_parametro_chave (chave)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 5. produto_local: produtos de copa e papelaria do estoque local (RN18)
-- ---------------------------------------------------------------------
CREATE TABLE produto_local (
  id_produto_local INT UNSIGNED NOT NULL AUTO_INCREMENT,
  id_biblioteca    INT UNSIGNED NOT NULL,
  descricao        VARCHAR(150) NOT NULL,
  categoria        ENUM('COPA','PAPELARIA') NOT NULL,
  unidade_medida   VARCHAR(30)  NOT NULL,
  saldo_atual      DECIMAL(12,2) NOT NULL DEFAULT 0,
  situacao         ENUM('ATIVO','INATIVO') NOT NULL DEFAULT 'ATIVO',
  PRIMARY KEY (id_produto_local),
  UNIQUE KEY uk_produto_biblioteca_descricao (id_biblioteca, descricao),
  CONSTRAINT fk_produto_biblioteca FOREIGN KEY (id_biblioteca)
    REFERENCES biblioteca (id_biblioteca),
  CONSTRAINT ck_produto_saldo CHECK (saldo_atual >= 0)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 6. pedido: protocolo no envio e código do pedido no fechamento (RN08)
-- ---------------------------------------------------------------------
CREATE TABLE pedido (
  id_pedido            INT UNSIGNED NOT NULL AUTO_INCREMENT,
  protocolo            VARCHAR(30) NOT NULL,
  codigo_pedido        VARCHAR(30) NULL COMMENT 'Gerado pelo Estoque Central no fechamento',
  id_biblioteca        INT UNSIGNED NOT NULL,
  id_gestor            INT UNSIGNED NOT NULL,
  situacao             ENUM('PEDIDO_ENVIADO','RESPOSTA_ATRASADA','ATENDIMENTO_TOTAL','ATENDIMENTO_PARCIAL',
                            'NAO_ATENDIDO','PEDIDO_FECHADO','PREPARANDO_PEDIDO','PEDIDO_A_CAMINHO',
                            'PEDIDO_ENTREGUE','RECEBIMENTO_CONFIRMADO','CANCELADO')
                       NOT NULL DEFAULT 'PEDIDO_ENVIADO',
  data_envio           DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  data_limite_resposta DATETIME NULL COMMENT 'Preenchida automaticamente no envio (gatilho)',
  data_resposta        DATETIME NULL,
  data_fechamento      DATETIME NULL,
  data_entrega         DATETIME NULL,
  trancado             BOOLEAN NOT NULL DEFAULT FALSE COMMENT 'RN19: processo encerrado e reservado para auditoria da Prefeitura',
  data_trancamento     DATETIME NULL,
  PRIMARY KEY (id_pedido),
  UNIQUE KEY uk_pedido_protocolo (protocolo),
  UNIQUE KEY uk_pedido_codigo (codigo_pedido),
  KEY idx_pedido_biblioteca_situacao (id_biblioteca, situacao),
  CONSTRAINT fk_pedido_biblioteca FOREIGN KEY (id_biblioteca)
    REFERENCES biblioteca (id_biblioteca),
  CONSTRAINT fk_pedido_gestor FOREIGN KEY (id_gestor)
    REFERENCES usuario (id_usuario),
  CONSTRAINT ck_pedido_codigo_fechamento CHECK (
    situacao IN ('PEDIDO_ENVIADO','RESPOSTA_ATRASADA','ATENDIMENTO_TOTAL','ATENDIMENTO_PARCIAL','NAO_ATENDIDO','CANCELADO')
    OR codigo_pedido IS NOT NULL
  )
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 7. item_pedido: itens informados pela biblioteca e resposta por item (RN06)
-- ---------------------------------------------------------------------
CREATE TABLE item_pedido (
  id_item           INT UNSIGNED NOT NULL AUTO_INCREMENT,
  id_pedido         INT UNSIGNED NOT NULL,
  descricao_produto VARCHAR(150) NOT NULL,
  categoria         ENUM('COPA','PAPELARIA') NOT NULL,
  unidade_medida    VARCHAR(30)  NOT NULL,
  qtd_solicitada    DECIMAL(12,2) NOT NULL,
  possui_produto    BOOLEAN NULL,
  qtd_a_fornecer    DECIMAL(12,2) NULL,
  qtd_nao_atendida  DECIMAL(12,2) GENERATED ALWAYS AS (qtd_solicitada - IFNULL(qtd_a_fornecer, 0)) STORED,
  situacao_item     ENUM('PENDENTE','ATENDIMENTO_TOTAL','ATENDIMENTO_PARCIAL','INDISPONIVEL') NOT NULL DEFAULT 'PENDENTE',
  id_produto_local  INT UNSIGNED NULL COMMENT 'Associado pelo Gestor Local no fechamento',
  PRIMARY KEY (id_item),
  KEY idx_item_pedido (id_pedido),
  CONSTRAINT fk_item_pedido FOREIGN KEY (id_pedido)
    REFERENCES pedido (id_pedido),
  CONSTRAINT fk_item_produto_local FOREIGN KEY (id_produto_local)
    REFERENCES produto_local (id_produto_local),
  CONSTRAINT ck_item_qtd_solicitada CHECK (qtd_solicitada > 0),
  CONSTRAINT ck_item_qtd_a_fornecer CHECK (
    qtd_a_fornecer IS NULL OR (qtd_a_fornecer >= 0 AND qtd_a_fornecer <= qtd_solicitada)
  )
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 8. historico_pedido: linha do tempo do pedido (append-only - RN09)
-- ---------------------------------------------------------------------
CREATE TABLE historico_pedido (
  id_historico    INT UNSIGNED NOT NULL AUTO_INCREMENT,
  id_pedido       INT UNSIGNED NOT NULL,
  status_anterior VARCHAR(30) NULL,
  status_novo     VARCHAR(30) NOT NULL,
  id_usuario      INT UNSIGNED NULL COMMENT 'Nulo quando a mudança é automática do sistema',
  data_hora       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  observacao      VARCHAR(255) NULL,
  PRIMARY KEY (id_historico),
  KEY idx_historico_pedido (id_pedido, data_hora),
  CONSTRAINT fk_historico_pedido FOREIGN KEY (id_pedido)
    REFERENCES pedido (id_pedido),
  CONSTRAINT fk_historico_usuario FOREIGN KEY (id_usuario)
    REFERENCES usuario (id_usuario)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 9. recebimento: baixa da entrega - entrega única por pedido (RN11, RN12)
-- ---------------------------------------------------------------------
CREATE TABLE recebimento (
  id_recebimento          INT UNSIGNED NOT NULL AUTO_INCREMENT,
  id_pedido               INT UNSIGNED NOT NULL,
  codigo_pedido_informado VARCHAR(30)  NOT NULL,
  id_usuario_baixa        INT UNSIGNED NOT NULL,
  nome_entregador         VARCHAR(150) NOT NULL,
  nome_recebedor          VARCHAR(150) NOT NULL,
  data_entrega            DATE NOT NULL,
  hora_entrega            TIME NOT NULL,
  possui_problema         BOOLEAN NOT NULL DEFAULT FALSE,
  tipo_problema           ENUM('FALTA','PRODUTO_TROCADO','INCORRETO','AVARIADO','OUTRO') NULL,
  relato_problema         TEXT NULL,
  data_hora_confirmacao   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id_recebimento),
  UNIQUE KEY uk_recebimento_pedido (id_pedido),
  CONSTRAINT fk_recebimento_pedido FOREIGN KEY (id_pedido)
    REFERENCES pedido (id_pedido),
  CONSTRAINT fk_recebimento_usuario FOREIGN KEY (id_usuario_baixa)
    REFERENCES usuario (id_usuario),
  CONSTRAINT ck_recebimento_problema CHECK (
    possui_problema = FALSE OR (tipo_problema IS NOT NULL AND relato_problema IS NOT NULL)
  )
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 10. item_recebimento: quantidades conferidas por item
-- ---------------------------------------------------------------------
CREATE TABLE item_recebimento (
  id_item_recebimento INT UNSIGNED NOT NULL AUTO_INCREMENT,
  id_recebimento      INT UNSIGNED NOT NULL,
  id_item_pedido      INT UNSIGNED NOT NULL,
  qtd_esperada        DECIMAL(12,2) NOT NULL,
  qtd_recebida        DECIMAL(12,2) NOT NULL,
  divergencia         DECIMAL(12,2) GENERATED ALWAYS AS (qtd_esperada - qtd_recebida) STORED,
  PRIMARY KEY (id_item_recebimento),
  UNIQUE KEY uk_item_recebimento (id_recebimento, id_item_pedido),
  CONSTRAINT fk_itemrec_recebimento FOREIGN KEY (id_recebimento)
    REFERENCES recebimento (id_recebimento),
  CONSTRAINT fk_itemrec_item_pedido FOREIGN KEY (id_item_pedido)
    REFERENCES item_pedido (id_item),
  CONSTRAINT ck_itemrec_qtd CHECK (qtd_recebida >= 0 AND qtd_esperada >= 0)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 11. movimentacao_local: entradas (por baixa), saídas e ajustes (RN14)
-- ---------------------------------------------------------------------
CREATE TABLE movimentacao_local (
  id_movimentacao     INT UNSIGNED NOT NULL AUTO_INCREMENT,
  id_biblioteca       INT UNSIGNED NOT NULL,
  id_produto_local    INT UNSIGNED NOT NULL,
  tipo                ENUM('ENTRADA','SAIDA','AJUSTE') NOT NULL,
  quantidade          DECIMAL(12,2) NOT NULL COMMENT 'ENTRADA/SAIDA positivas; AJUSTE pode ser positivo ou negativo',
  id_usuario          INT UNSIGNED NOT NULL,
  data_hora           DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  id_item_recebimento INT UNSIGNED NULL COMMENT 'Obrigatório para ENTRADA (origem na baixa)',
  destino             VARCHAR(150) NULL,
  justificativa       VARCHAR(255) NULL,
  PRIMARY KEY (id_movimentacao),
  KEY idx_mov_produto (id_produto_local, data_hora),
  CONSTRAINT fk_mov_biblioteca FOREIGN KEY (id_biblioteca)
    REFERENCES biblioteca (id_biblioteca),
  CONSTRAINT fk_mov_produto FOREIGN KEY (id_produto_local)
    REFERENCES produto_local (id_produto_local),
  CONSTRAINT fk_mov_usuario FOREIGN KEY (id_usuario)
    REFERENCES usuario (id_usuario),
  CONSTRAINT fk_mov_item_recebimento FOREIGN KEY (id_item_recebimento)
    REFERENCES item_recebimento (id_item_recebimento),
  CONSTRAINT ck_mov_regras CHECK (
    (tipo = 'ENTRADA' AND quantidade > 0 AND id_item_recebimento IS NOT NULL)
    OR (tipo = 'SAIDA' AND quantidade > 0)
    OR (tipo = 'AJUSTE' AND quantidade <> 0 AND justificativa IS NOT NULL)
  )
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 12. ocorrencia: sempre vinculada ao código do pedido (RN13)
-- ---------------------------------------------------------------------
CREATE TABLE ocorrencia (
  id_ocorrencia     INT UNSIGNED NOT NULL AUTO_INCREMENT,
  numero            VARCHAR(30) NOT NULL,
  id_pedido         INT UNSIGNED NOT NULL,
  codigo_pedido     VARCHAR(30) NOT NULL,
  id_biblioteca     INT UNSIGNED NOT NULL,
  situacao          ENUM('ABERTA','RESPONDIDA','ENCERRADA') NOT NULL DEFAULT 'ABERTA',
  id_gestor         INT UNSIGNED NOT NULL,
  data_abertura     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  data_encerramento DATETIME NULL,
  PRIMARY KEY (id_ocorrencia),
  UNIQUE KEY uk_ocorrencia_numero (numero),
  KEY idx_ocorrencia_pedido (id_pedido),
  CONSTRAINT fk_ocorrencia_pedido FOREIGN KEY (id_pedido)
    REFERENCES pedido (id_pedido),
  CONSTRAINT fk_ocorrencia_codigo FOREIGN KEY (codigo_pedido)
    REFERENCES pedido (codigo_pedido),
  CONSTRAINT fk_ocorrencia_biblioteca FOREIGN KEY (id_biblioteca)
    REFERENCES biblioteca (id_biblioteca),
  CONSTRAINT fk_ocorrencia_gestor FOREIGN KEY (id_gestor)
    REFERENCES usuario (id_usuario)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 13. historico_ocorrencia: abertura, resposta e encerramento (append-only)
-- ---------------------------------------------------------------------
CREATE TABLE historico_ocorrencia (
  id_historico_ocorrencia INT UNSIGNED NOT NULL AUTO_INCREMENT,
  id_ocorrencia           INT UNSIGNED NOT NULL,
  id_usuario              INT UNSIGNED NOT NULL,
  perfil                  ENUM('GESTOR_LOCAL','ESTOQUE_CENTRAL') NOT NULL,
  tipo_evento             ENUM('ABERTURA','RESPOSTA','DECISAO','ENCERRAMENTO') NOT NULL,
  conteudo                TEXT NOT NULL,
  data_hora               DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id_historico_ocorrencia),
  KEY idx_histoco_ocorrencia (id_ocorrencia, data_hora),
  CONSTRAINT fk_histoco_ocorrencia FOREIGN KEY (id_ocorrencia)
    REFERENCES ocorrencia (id_ocorrencia),
  CONSTRAINT fk_histoco_usuario FOREIGN KEY (id_usuario)
    REFERENCES usuario (id_usuario)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 14. auditoria: trilha de auditoria (append-only - RN15)
-- ---------------------------------------------------------------------
CREATE TABLE auditoria (
  id_auditoria  BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  id_usuario    INT UNSIGNED NULL,
  id_biblioteca INT UNSIGNED NULL,
  entidade      VARCHAR(60)  NOT NULL,
  registro      VARCHAR(60)  NOT NULL,
  acao          VARCHAR(30)  NOT NULL,
  justificativa VARCHAR(255) NULL,
  data_hora     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id_auditoria),
  KEY idx_auditoria_entidade (entidade, registro),
  CONSTRAINT fk_auditoria_usuario FOREIGN KEY (id_usuario)
    REFERENCES usuario (id_usuario),
  CONSTRAINT fk_auditoria_biblioteca FOREIGN KEY (id_biblioteca)
    REFERENCES biblioteca (id_biblioteca)
) ENGINE=InnoDB;

-- =====================================================================
-- GATILHOS (TRIGGERS) - regras que o CHECK não alcança
-- =====================================================================
DELIMITER $$

-- RN09/RN15: históricos e auditoria não podem ser alterados nem excluídos
CREATE TRIGGER trg_hist_pedido_bloqueia_update BEFORE UPDATE ON historico_pedido
FOR EACH ROW BEGIN
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Linha do tempo nao pode ser alterada.';
END$$
CREATE TRIGGER trg_hist_pedido_bloqueia_delete BEFORE DELETE ON historico_pedido
FOR EACH ROW BEGIN
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Linha do tempo nao pode ser excluida.';
END$$
CREATE TRIGGER trg_hist_oco_bloqueia_update BEFORE UPDATE ON historico_ocorrencia
FOR EACH ROW BEGIN
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Historico de ocorrencia nao pode ser alterado.';
END$$
CREATE TRIGGER trg_hist_oco_bloqueia_delete BEFORE DELETE ON historico_ocorrencia
FOR EACH ROW BEGIN
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Historico de ocorrencia nao pode ser excluido.';
END$$
CREATE TRIGGER trg_auditoria_bloqueia_update BEFORE UPDATE ON auditoria
FOR EACH ROW BEGIN
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Auditoria nao pode ser alterada.';
END$$
CREATE TRIGGER trg_auditoria_bloqueia_delete BEFORE DELETE ON auditoria
FOR EACH ROW BEGIN
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Auditoria nao pode ser excluida.';
END$$
CREATE TRIGGER trg_mov_bloqueia_update BEFORE UPDATE ON movimentacao_local
FOR EACH ROW BEGIN
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Movimentacao nao pode ser alterada; registre um ajuste.';
END$$
CREATE TRIGGER trg_mov_bloqueia_delete BEFORE DELETE ON movimentacao_local
FOR EACH ROW BEGIN
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Movimentacao nao pode ser excluida; registre um ajuste.';
END$$

-- RN07: alteração de itens só até PREPARANDO_PEDIDO
CREATE TRIGGER trg_item_bloqueia_apos_caminho BEFORE UPDATE ON item_pedido
FOR EACH ROW BEGIN
  DECLARE v_sit VARCHAR(30);
  SELECT situacao INTO v_sit FROM pedido WHERE id_pedido = NEW.id_pedido;
  IF v_sit IN ('PEDIDO_A_CAMINHO','PEDIDO_ENTREGUE','RECEBIMENTO_CONFIRMADO','CANCELADO','NAO_ATENDIDO') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Pedido nao pode mais ser alterado; faca um novo pedido.';
  END IF;
END$$

-- RN07: cancelamento só até PREPARANDO_PEDIDO e linha do tempo sem retrocesso indevido
CREATE TRIGGER trg_pedido_valida_status BEFORE UPDATE ON pedido
FOR EACH ROW BEGIN
  -- RN19: pedido trancado (reservado para auditoria) não muda; o desbloqueio é feito
  --       somente pelo sistema interno da Prefeitura, fora deste módulo
  IF OLD.trancado = TRUE AND NEW.trancado = TRUE THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Pedido reservado para auditoria da Prefeitura.';
  END IF;
  IF NEW.situacao = 'CANCELADO' AND OLD.situacao IN
     ('PEDIDO_A_CAMINHO','PEDIDO_ENTREGUE','RECEBIMENTO_CONFIRMADO','NAO_ATENDIDO') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Pedido a caminho ou finalizado nao pode ser cancelado.';
  END IF;
  IF OLD.situacao IN ('RECEBIMENTO_CONFIRMADO','CANCELADO','NAO_ATENDIDO') AND NEW.situacao <> OLD.situacao THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Pedido ja esta em status final.';
  END IF;
  IF OLD.situacao IN ('PEDIDO_A_CAMINHO','PEDIDO_ENTREGUE')
     AND NEW.situacao NOT IN (OLD.situacao,'PEDIDO_ENTREGUE','RECEBIMENTO_CONFIRMADO') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Status invalido para pedido a caminho.';
  END IF;
  IF OLD.codigo_pedido IS NOT NULL AND (NEW.codigo_pedido IS NULL OR NEW.codigo_pedido <> OLD.codigo_pedido) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Codigo do pedido nao pode ser alterado.';
  END IF;
END$$

-- RN09: toda mudança de status entra automaticamente na linha do tempo
CREATE TRIGGER trg_pedido_linha_do_tempo AFTER UPDATE ON pedido
FOR EACH ROW BEGIN
  IF NEW.situacao <> OLD.situacao THEN
    INSERT INTO historico_pedido (id_pedido, status_anterior, status_novo, id_usuario, observacao)
    VALUES (NEW.id_pedido, OLD.situacao, NEW.situacao, @id_usuario_sessao, NULL);
  END IF;
END$$

-- RN17: calcula a data-limite de resposta a partir do parâmetro
--       (dias corridos; o cálculo em dias úteis pode ser feito pela aplicação)
CREATE TRIGGER trg_pedido_prazo BEFORE INSERT ON pedido
FOR EACH ROW BEGIN
  DECLARE v_prazo INT DEFAULT 5;
  SELECT CAST(valor AS UNSIGNED) INTO v_prazo FROM parametro WHERE chave = 'prazo_resposta_dias';
  IF NEW.data_limite_resposta IS NULL THEN
    SET NEW.data_limite_resposta = DATE_ADD(IFNULL(NEW.data_envio, NOW()), INTERVAL v_prazo DAY);
  END IF;
END$$

CREATE TRIGGER trg_pedido_linha_do_tempo_ins AFTER INSERT ON pedido
FOR EACH ROW BEGIN
  INSERT INTO historico_pedido (id_pedido, status_anterior, status_novo, id_usuario, observacao)
  VALUES (NEW.id_pedido, NULL, NEW.situacao, NEW.id_gestor, 'Pedido enviado pelo canal');
END$$

-- RN19: nada de novo em ocorrências de pedido trancado
CREATE TRIGGER trg_ocorrencia_trancado BEFORE INSERT ON ocorrencia
FOR EACH ROW BEGIN
  IF (SELECT trancado FROM pedido WHERE id_pedido = NEW.id_pedido) = TRUE THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Pedido trancado para auditoria.';
  END IF;
END$$

CREATE TRIGGER trg_ocorrencia_upd_trancado BEFORE UPDATE ON ocorrencia
FOR EACH ROW BEGIN
  IF (SELECT trancado FROM pedido WHERE id_pedido = NEW.id_pedido) = TRUE THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Pedido trancado para auditoria.';
  END IF;
END$$

CREATE TRIGGER trg_hist_oco_trancado BEFORE INSERT ON historico_ocorrencia
FOR EACH ROW BEGIN
  IF (SELECT p.trancado FROM ocorrencia o JOIN pedido p ON p.id_pedido = o.id_pedido
       WHERE o.id_ocorrencia = NEW.id_ocorrencia) = TRUE THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Pedido trancado para auditoria.';
  END IF;
END$$

-- RN12: baixa só para pedido a caminho/entregue e com código conferido
CREATE TRIGGER trg_recebimento_valida BEFORE INSERT ON recebimento
FOR EACH ROW BEGIN
  DECLARE v_sit VARCHAR(30);
  DECLARE v_cod VARCHAR(30);
  SELECT situacao, codigo_pedido INTO v_sit, v_cod FROM pedido WHERE id_pedido = NEW.id_pedido;
  IF v_sit NOT IN ('PEDIDO_A_CAMINHO','PEDIDO_ENTREGUE') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Baixa permitida apenas para pedido a caminho ou entregue.';
  END IF;
  IF v_cod IS NULL OR NEW.codigo_pedido_informado <> v_cod THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Codigo do pedido informado nao confere.';
  END IF;
END$$

-- RN14: saldo atualizado pela movimentação; saída maior que o saldo é bloqueada
CREATE TRIGGER trg_mov_valida_saldo BEFORE INSERT ON movimentacao_local
FOR EACH ROW BEGIN
  DECLARE v_saldo DECIMAL(12,2);
  SELECT saldo_atual INTO v_saldo FROM produto_local WHERE id_produto_local = NEW.id_produto_local;
  IF NEW.tipo = 'SAIDA' AND NEW.quantidade > v_saldo THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Saida maior que o saldo disponivel.';
  END IF;
  IF NEW.tipo = 'AJUSTE' AND v_saldo + NEW.quantidade < 0 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Ajuste deixaria o saldo negativo.';
  END IF;
END$$

CREATE TRIGGER trg_mov_atualiza_saldo AFTER INSERT ON movimentacao_local
FOR EACH ROW BEGIN
  UPDATE produto_local
     SET saldo_atual = saldo_atual + CASE NEW.tipo
                                       WHEN 'ENTRADA' THEN NEW.quantidade
                                       WHEN 'SAIDA'   THEN -NEW.quantidade
                                       ELSE NEW.quantidade
                                     END
   WHERE id_produto_local = NEW.id_produto_local;
END$$

DELIMITER ;

-- =====================================================================
-- DADOS INICIAIS
-- =====================================================================
INSERT INTO parametro (chave, valor, descricao) VALUES
  ('prazo_resposta_dias', '5', 'Prazo de resposta do Estoque Central em dias úteis (a confirmar com a Prefeitura)'),
  ('max_tentativas_login', '5', 'Tentativas de login inválidas antes do bloqueio temporário'),
  ('bloqueio_login_minutos', '15', 'Tempo de bloqueio temporário após exceder as tentativas');

INSERT INTO biblioteca (nome, situacao) VALUES ('Biblioteca Aureliano Leite', 'ATIVA');

-- Observações:
-- 1) As senhas devem ser gravadas já em hash (Argon2id ou bcrypt) pela aplicação; o banco nunca recebe a senha original.
-- 2) Antes de cada operação, a aplicação deve executar: SET @id_usuario_sessao = <id do usuário logado>;
--    assim a linha do tempo registra quem fez cada mudança de status.
-- 3) Ajustes de saldo devem ser permitidos apenas ao perfil GESTOR_LOCAL (regra validada na aplicação).
-- 4) RN19: encerrado o processo, o módulo tranca o pedido (trancado = TRUE). A consulta e o desbloqueio
--    pertencem ao sistema interno da Prefeitura (auditoria), que executa: UPDATE pedido SET trancado = FALSE ...
