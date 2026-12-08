-- =====================================================================
-- SGA-BAL - ATUALIZAÇÃO de um banco sga_bal JÁ EXISTENTE (mantém os dados)
-- Leva a versão anterior (Atividade 5) para a versão atual (Atividade 6):
--   1) usuario: cpf, matricula e telefone (campos com máscara no sistema)
--   2) pedido : trancado e data_trancamento (cadeado "Reservado para auditoria")
--   3) gatilhos do cadeado (pedido trancado não pode ser alterado)
-- Pode ser executado mais de uma vez: o que já existir é mantido.
-- MySQL 8.0.16 ou superior. No Workbench: File > Open SQL Script > raio (Execute).
-- Se preferir recriar o banco do zero, use o sga_bal_mysql.sql (apaga os dados).
-- =====================================================================
USE sga_bal;

DELIMITER $$

-- Procedimentos auxiliares (removidos no final do script)
DROP PROCEDURE IF EXISTS sga_add_coluna$$
CREATE PROCEDURE sga_add_coluna(IN p_tabela VARCHAR(64), IN p_coluna VARCHAR(64), IN p_definicao TEXT)
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.COLUMNS
                  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = p_tabela AND COLUMN_NAME = p_coluna) THEN
    SET @sga_sql = CONCAT('ALTER TABLE ', p_tabela, ' ADD COLUMN ', p_coluna, ' ', p_definicao);
    PREPARE st FROM @sga_sql; EXECUTE st; DEALLOCATE PREPARE st;
  END IF;
END$$

DROP PROCEDURE IF EXISTS sga_add_restricao$$
CREATE PROCEDURE sga_add_restricao(IN p_tabela VARCHAR(64), IN p_nome VARCHAR(64), IN p_definicao TEXT)
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.TABLE_CONSTRAINTS
                  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = p_tabela AND CONSTRAINT_NAME = p_nome) THEN
    SET @sga_sql = CONCAT('ALTER TABLE ', p_tabela, ' ADD CONSTRAINT ', p_nome, ' ', p_definicao);
    PREPARE st FROM @sga_sql; EXECUTE st; DEALLOCATE PREPARE st;
  END IF;
END$$

DELIMITER ;

-- ---------------------------------------------------------------------
-- 1) usuario: CPF, matrícula e telefone (gravados só com dígitos)
-- ---------------------------------------------------------------------
CALL sga_add_coluna('usuario', 'cpf',       "CHAR(11) NULL COMMENT 'Somente dígitos; exibido com máscara 000.000.000-00' AFTER login");
CALL sga_add_coluna('usuario', 'matricula', "VARCHAR(8) NULL COMMENT 'Matrícula funcional na Prefeitura (somente dígitos)' AFTER cpf");
CALL sga_add_coluna('usuario', 'telefone',  "VARCHAR(11) NULL COMMENT 'Somente dígitos; exibido com máscara (00) 00000-0000' AFTER matricula");
CALL sga_add_restricao('usuario', 'uk_usuario_cpf',      "UNIQUE (cpf)");
CALL sga_add_restricao('usuario', 'ck_usuario_cpf',      "CHECK (cpf IS NULL OR cpf REGEXP '^[0-9]{11}$')");
CALL sga_add_restricao('usuario', 'ck_usuario_telefone', "CHECK (telefone IS NULL OR telefone REGEXP '^[0-9]{10,11}$')");

-- ---------------------------------------------------------------------
-- 2) pedido: cadeado do processo encerrado (RN19)
-- ---------------------------------------------------------------------
CALL sga_add_coluna('pedido', 'trancado',         "BOOLEAN NOT NULL DEFAULT FALSE COMMENT 'RN19: processo encerrado e reservado para auditoria da Prefeitura' AFTER data_entrega");
CALL sga_add_coluna('pedido', 'data_trancamento', "DATETIME NULL AFTER trancado");

DROP PROCEDURE IF EXISTS sga_add_coluna;
DROP PROCEDURE IF EXISTS sga_add_restricao;

-- ---------------------------------------------------------------------
-- 3) Gatilhos do cadeado (recriados na versão atual)
-- ---------------------------------------------------------------------
DROP TRIGGER IF EXISTS trg_pedido_valida_status;
DROP TRIGGER IF EXISTS trg_ocorrencia_trancado;
DROP TRIGGER IF EXISTS trg_ocorrencia_upd_trancado;
DROP TRIGGER IF EXISTS trg_hist_oco_trancado;

DELIMITER $$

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

DELIMITER ;

-- ---------------------------------------------------------------------
-- Conferência (deve mostrar cpf, matricula, telefone e trancado, data_trancamento)
-- ---------------------------------------------------------------------
SELECT TABLE_NAME AS tabela, COLUMN_NAME AS coluna_nova
  FROM information_schema.COLUMNS
 WHERE TABLE_SCHEMA = DATABASE()
   AND ((TABLE_NAME = 'usuario' AND COLUMN_NAME IN ('cpf','matricula','telefone'))
     OR (TABLE_NAME = 'pedido'  AND COLUMN_NAME IN ('trancado','data_trancamento')));
