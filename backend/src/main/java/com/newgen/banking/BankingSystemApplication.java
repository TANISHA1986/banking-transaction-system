package com.newgen.banking;

import com.newgen.banking.config.MailProperties;
import com.newgen.banking.config.SecurityProperties;
import com.newgen.banking.executor.TransactionExecutorProperties;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.context.properties.EnableConfigurationProperties;

@SpringBootApplication
@EnableConfigurationProperties({
		TransactionExecutorProperties.class,
		SecurityProperties.class,
		MailProperties.class
})
public class BankingSystemApplication {

	public static void main(String[] args) {
		SpringApplication.run(BankingSystemApplication.class, args);
	}

}
